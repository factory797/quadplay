/* Copyright 2026 Shmuel Ravensky, 2019-2025 Morgan McGuire. LGPL 3.0 License */

"use strict";

const conduitNetwork = {
    // Status of the connection to the signalling server, which is indicative of the systems's
    // readiness to create peer connections.
    //
    // 'uninitialized' -> 'pending' -> 'online' <--> 'offline'
    //                        |                         ^
    //                        '-------------------------'
    //
    //
    // If in the uninitialized state, with a non-null node_netid, this indicates that
    // the signalling server closed the connection but the system has been previously
    // initialized. This distinguishes from the case of never having been initialized.
    status: 'uninitialized',

    // The PeerJS peer for this node
    peer: null,

    // Unique ID string for this game web server
    game_uuid: null,

    // Store the node netid for immediate access prior to the peerjs peer
    // connecting to the signalling server and being able to report its
    // peerjsid back for conversion to a netid.
    node_netid: null,

    // Table of outstanding discovery server connection attempts
    // Maps peerjs_id -> {successCallback, disconnectCallback}. Used
    // to route errors on peer to the appropriate attempt.
    pending_discovery_connections: {},

    // Maps a group netid to the discovery server state (peer object and client_table) for
    // that group. An entry exists only if this node is also the discovery server for the group,
    // which occurs if it is the first member of the group or if the previous server went offline
    // and this node took over. This is empty for most nodes. A conduit on this node registers
    // with its own group's entry directly, because a phone on a cellular network may be unable
    // to open a WebRTC connection to itself.
    discovery_server_table: {},

    // True after init() has registered the page visibility listeners, which persist across reset_conduits()
    page_listener_registered: false,

    // Queue of functions to execute when the peer comes online
    // Usually contains only one function (from make_conduit calls during startup)
    work_queue: [],

    // Set of WeakRef to all open conduits for cleanup on disconnection from the signalling
    // server or at program termination. Also used to match incoming PeerJS connections
    // to the appropriate conduit based on conduit_netid in connection metadata.
    // Note that JavaScript WeakSet does not allow iteration, so cannot be used here.
    open_conduits: new Set(),

    // Queue of incoming PeerJS connections for single conduits that reference this node's
    // netid. These are delayed until conduit_listen() is called to create the appropriate conduit.
    listen_queue: [],

    // Configurable logging function
    log: console.log,

    // If not null, this is a setInterval() timer ID for the peer-to-signalling-server reconnect attempt.
    // It is not used for discovery server reconnects, which are handled with transient setTimer()
    // calls.
    reconnect_timer: null,

    // State reported by get_conduit_diagnostic_code(). `error_type` is the type of the most
    // recent peer.js error on this node's peer since the page loaded. `init_time` and `open_time`
    // are performance.now() values for the most recent init() and for its first 'open' event.
    diagnostic: {error_type: null, init_time: null, open_time: null},

    // For handling discovery server disconnection on a group conduit. The value
    // used at a node is a random number between a few milliseconds and this value.
    DISCOVERY_SERVER_TAKEOVER_MAX_DELAY_SECONDS: 1.0,

    // For handling discovery server initial connection on a group conduit,
    // which may fail due to there being no server, or for this node being offline
    DISCOVERY_INITIAL_RECONNECT_DELAY_SECONDS: 0.3,

    // Timeout for discovery server connection attempts (PeerJS doesn't always timeout reliably).
    // A node whose attempt is not open after this time volunteers as the discovery server. The
    // signalling server reports a missing peer only after its own 5 second message expiration,
    // so this timeout is the first signal that the discovery server may not exist.
    DISCOVERY_CONNECTION_TIMEOUT_SECONDS: 4,
    
    // For handling signalling server disconnection of the peer.js peer. This is how frequently
    // network reconnects are attempted when kicked offline
    NETWORK_RECONNECT_DELAY_SECONDS: 0.25
};


// Scope line for private namespace to avoid polluting the 
// rest of the quadplay system namespace with network helpers.
{

/* Initialize the API if it is not already. On return after the first call the communication
   to the signalling server to establish communication will still be pending.

   `node_netid` - Use this id if creating, if defined. Used only by set_node_netid(). */
conduitNetwork.init = function init(node_netid) {
    if (conduitNetwork.peer) {
        // Already initialized
        return;
    }

    // In the case of a forced disconnection from a close, allow coming back with the original node_netid
    // if the program wants to rebuild the conduits. 
    if (conduitNetwork.node_netid) {
        node_netid = conduitNetwork.node_netid;
    }

    if (! node_netid) {
        // Generate a random node_netid if none was provided or sticky from a forced disconnection
        // Browsers provide randomUUID only in a secure context
        node_netid = 'node_netid ' + ((window.crypto && window.crypto.randomUUID) ? window.crypto.randomUUID() : 'x' + Math.random().toString(36).substring(3));
    }

    if (! node_netid.startsWith('node_netid ')) {
        throw new Error('Illegal node_netid');
    }
   
    // Store the node netid for immediate access
    conduitNetwork.node_netid = node_netid;
    conduitNetwork.game_uuid = ' '  + ((gameURL.startsWith('quad://')) ? location.href : '') + gameURL;
    conduitNetwork.peer = new Peer(netid_to_peerid(node_netid));
    register_page_listeners();
    conduitNetwork.diagnostic.init_time = performance.now();
    conduitNetwork.diagnostic.open_time = null;

    conduitNetwork.log('game_uuid =', conduitNetwork.game_uuid);
    
    // Set status to pending while awaiting connection to signaling server
    conduitNetwork.status = 'pending';
    
    // Set up peer open handler - connection to signaling server succeeded
    conduitNetwork.peer.on('open', function (id) {
        const wasOffline = (conduitNetwork.status === 'offline');

        if (conduitNetwork.diagnostic.open_time === null) {
            conduitNetwork.diagnostic.open_time = performance.now();
        }

        if (wasOffline) {
            conduitNetwork.log('Network back online');
            handle_network_reconnection();
        } else {
            conduitNetwork.log(`Connected to signaling server using my netid: "<code>${peerid_to_netid(id)}</code>"`);
            conduitNetwork.status = 'online';
        }
        
        // Execute all queued functions now that we're online
        // Usually contains only one function (from make_conduit calls during startup)
        while (conduitNetwork.work_queue.length > 0) {
            const queuedFunction = conduitNetwork.work_queue.shift();
            // If a queued function throws an exception, that's a program logic error - don't catch it
            queuedFunction();
        }
    });
    
    // Set up peer disconnected handler. When this event occurs, the peer is disconnected from signaling 
    // server but can reconnect. This event is fired repeatedly while disconnected, not just once on disconnect.
    conduitNetwork.peer.on('disconnected', function(id) {
        if (conduitNetwork.status === 'offline') {
            console.log('Ignored peer.js repeated disconnected event');
            return;
        }

        conduitNetwork.log(`Disconnected from signaling server (netid: "<code>${peerid_to_netid(id)}</code>")`);
        conduitNetwork.log('conduitNetwork.status =', conduitNetwork.status);
        conduitNetwork.status = 'offline';
        handle_network_disconnection();
    });
    
    // Set up peer close handler - connection to signaling server lost permanently
    conduitNetwork.peer.on('close', function() {
        if (conduitNetwork.status === 'uninitialized') {
            // We received this event after we intentionally closed the connection during reset_conduits,
            // so there is nothing to do.
            conduitNetwork.log('Ignored peer.js signalling server close event that was triggered by reset_conduits()');
        } else if (conduitNetwork.status === 'pending') {

            conduitNetwork.log('Ignored peer.js signalling server close event while connecting');
        } else if (conduitNetwork.status === 'offline') {

            conduitNetwork.log('Ignored peer.js signalling server close event while already offline');

        } else {
            console.assert(conduitNetwork.status === 'online');
            conduitNetwork.log('conduitNetwork.status =', conduitNetwork.status);

            // We *can* try to connected to the signalling server and force the same peer.js ID, 
            // but will have to rebuild all peer.js connections rather than reconnect() them. That 
            // is not implemented yet, so force everything to offline and closed.
            conduitNetwork.log('Lost connection to signaling server (closed)');
            conduitNetwork.reset_conduits(false);
        }
    });
    
    // Set up centralized error handler for discovery server connection failures. This handler
    // is called with 'peer-unavailable' when trying to connect to a discovery server that does not
    // exist, and called with 'network' repeatedly when offline due to reconnect() calls
    conduitNetwork.peer.on('error', function(err) {
        conduitNetwork.diagnostic.error_type = err.type;

        if (err.type === 'peer-unavailable') {
            // Check if this error is for a discovery server we're trying to connect to
            for (const peerjs_id in conduitNetwork.pending_discovery_connections) {
                if (err.message.indexOf(peerjs_id) !== -1) {
                    const conduit = conduitNetwork.pending_discovery_connections[peerjs_id];
                    delete conduitNetwork.pending_discovery_connections[peerjs_id];
                    
                    // Trigger the error handler on the discovery connection if it exists
                    if (conduit && conduit.$discovery_error_callback) {
                        // Call the error handler directly instead of using undocumented emit()
                        conduit.$discovery_error_callback(err);
                    }
                    return;
                }
            }
            conduitNetwork.log('peer-unavailable error did not match any pending discovery connections');

        } else if (err.type === 'network' || err.type === 'browser-incompatible') {
            // As of July 2025, when offline:
            //   FireFox -> browser-incompatible error
            //   Chromium -> network error

            if (conduitNetwork.status === 'pending') {
                // Trying to start while offline
                conduitNetwork.log('Initial connect to the signaling server failed. Starting with offline status.');

                // We are not going to succeed in creating the peer in the first place.
                if (err.type === 'network') {
                    // peer.js does not retry the signalling server by itself, and it
                    // keeps this peer able to reconnect() after a network error.
                    handle_network_disconnection();
                } else {
                    // peer.js destroyed this peer, so it cannot reconnect()
                    conduitNetwork.status = 'offline';
                }

            } else if (conduitNetwork.status !== 'offline') {
                // Connection to signaling server lost.
                conduitNetwork.log('Lost connection to signaling server. Changing to offline status.');
                handle_network_disconnection();
            } else {
                console.log('Ignored peer.js repeated network error because already offline');
                return;
            }

        } else if (err.type === 'unavailable-id' && conduitNetwork.status === 'offline') {
            // The signalling server still has this node's previous socket registered under
            // its ID. The reconnect timer retries until the signalling server releases the ID.
            console.log('Ignored peer.js unavailable-id error while reconnecting');

        } else {
            conduitNetwork.log('Unhandled peer error:', err);
            conduitNetwork.reset_conduits(true);
        }
    });
    
    // Set up handler for incoming peer connections
    conduitNetwork.peer.on('connection', register_incoming_connection);

}    


////////////////////////////////////////////////////////////////////////////////////
// quadplay API

/*
  Create a connection to one or more nodes on the network. netid is a string.

  If netid begins with the string "group_netid", then the conduit communicates
  many-to-many with all nodes in that group that are running the same game
  loaded from the same server, i.e., from the same URL. You do not need to
  put the name of your game in the ID. (The restriction to the same game is
  to make it harder for someone to fork your game and then corrupt its network
  communications.)

  If netid begins with the string "node_netid", then the conduit communicates
  one-to-one with a single node that was calling conduit_listen(). You must
  have obtained that netid through some side band, or chosen to make it fixed
  if you are connecting to a server.
*/
conduitNetwork.make_conduit = function make_conduit(netid = "group_netid 0000") {
    conduitNetwork.init();

    const conduit = create_conduit(netid);
    connect_conduit(conduit);
    return conduit;
}


/* Returns a new sealed conduit for `netid` with status 'pending' and no connections,
   registered in conduitNetwork.open_conduits. make_conduit() connects it to the
   group or node `netid`. For an incoming connection, `netid` is the remote node. */
function create_conduit(netid) {
    const conduit = {
        // kind: 'group' or 'node'
        $kind: netid.startsWith('group_netid') ? 'group' : 'node',

        // unified event queue (contains {type, node_netid, data} objects)
        // type: 'join', 'message', or 'leave'
        // data: only present for 'message' events, contains {message, from_netid}
        $event_queue: [],
        
        // The "offline" state in the public API means that the node
        // is disconnected from the signalling server, but may reconnect--
        // this is implemented by the conduit $status remaining "online" but
        // the accessor masking the value to "offline", avoiding the need
        // to change all conduit.$status values when reconnect is successful.
        $status: 'pending',

        ///////////////////////////////////////////////////////
        // For a group many:many connection

        // group: peerjs connection from the client to the discovery server, which is usually not on this node
        $discovery_dataconnection: null,

        // Maps netids to Peerjs dataconnections for group connections. This is the list of all other
        // peer nodes maintained by the client.
        $peer_dataconnection_table: {},

        // Defined by connect_to_discovery_server to abstract the many cases where discovery fails
        $discovery_error_callback: null,

        // History reported by get_conduit_diagnostic_code()
        $diagnostic: make_conduit_diagnostic()
    };

    Object.defineProperty(conduit, 'netid', {value: netid, writable: false});

    // If the network itself is offline, mask the conduit's status and just report
    // it as offline as well. This simplifies state management when restoring a connection.
    Object.defineProperty(conduit, 'status', {get() {
        if (conduitNetwork.status === 'offline') {
            return 'offline';
        } else {
            return conduit.$status;
        }
    }});
    
    // Seal the object after defining all properties
    Object.seal(conduit);

    // Add conduit as WeakRef to the set for disconnection handling
    conduitNetwork.open_conduits.add(new WeakRef(conduit));

    return conduit;
}


/* Connects a conduit from make_conduit() to its group or node, now or when the
   signalling server connection opens. */
function connect_conduit(conduit) {
    const netid = conduit.netid;
    let connectFunction;

    // If this is a group connection, connect to the discovery server for this netid. It will have 
    // the peerjs ID that is the group's ID.
    if (netid.startsWith('group_netid')) {        

        connectFunction = function do_discovery_connect() {
            connect_to_discovery_server(conduit, netid);
        }

    } else if (netid.startsWith("node_netid")) {

        connectFunction = function do_single_connect() {
            connect_to_peer(conduit, netid);

            // Set up keepalive if needed
            // TODO: Test whether PeerJS close handlers fire reliably when connections are abruptly closed.
            // If not, implement periodic ping/pong keepalive mechanism for single conduits.
        }

    } else {
        throw Error(`Illegal netid: "${netid}"`);
    }

    if (conduitNetwork.status === 'online') {
        connectFunction();
  } else if (conduitNetwork.status === 'pending' || conduitNetwork.status === 'offline') {
        conduitNetwork.work_queue.push(connectFunction);
    }
}


/* Get the netid for this node, which is a globally unique string per
  session unless set_node_netid() has been called. */
conduitNetwork.get_node_netid = function get_node_netid() {
    conduitNetwork.init();
    return conduitNetwork.node_netid;
}


/* Set the netid for this node, for a node that other nodes connect to by a fixed
   netid. Closes every conduit and connects to the signalling server under the
   new netid. */
conduitNetwork.set_node_netid = function set_node_netid(node_netid) {
    // Checked before the reset so that an illegal argument leaves the conduits open
    if (typeof node_netid !== 'string' || ! node_netid.startsWith('node_netid ')) {
        throw new Error('set_node_netid() requires a string that begins with "node_netid "');
    }

    conduitNetwork.reset_conduits(false);
    conduitNetwork.init(node_netid);
}


/* Get the network status: 'pending', 'online', or 'offline'.
   This indicates the connection status to the PeerJS signaling server. */
conduitNetwork.get_conduit_online_status = function get_conduit_online_status() {
    conduitNetwork.init();
    return conduitNetwork.status;
}


/* Call every frame on a node that other nodes connect to by its netid. Calls
   new_conduit_handler(conduit) once for each node that connected to this node
   with make_conduit() since the previous call, in arrival order. `conduit.netid`
   is the netid of that node. */
conduitNetwork.conduit_listen = function conduit_listen(new_conduit_handler) {
    if (typeof new_conduit_handler !== 'function') {
        throw new Error('conduit_listen() requires a new_conduit_handler function');
    }

    conduitNetwork.init();

    // A handler may call conduit_listen() or reset_conduits(), so remove each
    // conduit from the queue before the handler runs
    while (conduitNetwork.listen_queue.length > 0) {
        new_conduit_handler(conduitNetwork.listen_queue.shift());
    }
}


/* Send this message, which can be any serializable message, on a conduit or on
   every conduit in an array of conduits. Serializes the message once. */
conduitNetwork.conduit_send = function conduit_send(conduit, message) {
    const packet = serialize(message, quadplaySerializeTransform);
    for (const target of Array.isArray(conduit) ? conduit : [conduit]) {
        // Send to everyone (which for a single connection is one element)
        for (const dataconnection of Object.values(target.$peer_dataconnection_table)) {
            if (dataconnection.open) {
                dataconnection.send(packet);
            }
        }
    }
}

/* Iterate through all incoming messages and events on the conduit. Events are processed in order
  to preserve the sequence of join, message, and leave events. For each event, calls the appropriate
  handler: message_handler(message, node_netid, conduit) for messages, join_handler(node_netid, conduit)
  for joins, and leave_handler(node_netid, conduit) for leaves.*/
conduitNetwork.conduit_iterate = function conduit_iterate(conduit, message_handler, join_handler, leave_handler) {    
    // Process all events in order to preserve sequence
    while (conduit.$event_queue.length > 0) {
        const event = conduit.$event_queue.shift();
        
        switch (event.type) {
        case 'join':
            if (join_handler) { join_handler(event.node_netid, conduit); }
            break;
        case 'message':
            if (message_handler) { message_handler(event.data, (conduit.$kind === 'node') ? conduit.netid : event.node_netid, conduit); }
            break;
        case 'leave':
            if (leave_handler) { leave_handler(event.node_netid, conduit); }
            break;
        default:
            console.error('conduit_iterate: Unknown event type:', event.type);
            break;
        }
    }
}

conduitNetwork.conduit_close = function conduit_close(conduit) {
    // Conduit was still alive, update it to offline
    conduit.$status = 'closed';
    
    if (conduit.$kind === 'group') {
        // For group conduits, add all connected peers to leave queue and close connections
        for (const peer_netid in conduit.$peer_dataconnection_table) {
            const dataconnection = conduit.$peer_dataconnection_table[peer_netid];
            if (dataconnection) {
                // Add to leave queue
                conduit.$event_queue.push({type: 'leave', node_netid: peer_netid});
                
                // Close the PeerJS connection if not already closed
                if (dataconnection.open) {
                    dataconnection.close();
                }
            }
        }

        conduit.$peer_dataconnection_table = {};
        
        // Close discovery server connection if it exists
        if (conduit.$discovery_dataconnection) {
            conduit.$discovery_dataconnection.close();
            conduit.$discovery_dataconnection = null;
        }

        // Leave the client table of a discovery server on this node, which the
        // conduit registered with directly. The discovery server stays up.
        const server = conduitNetwork.discovery_server_table[conduit.netid];
        if (server) {
            delete server.client_table[conduitNetwork.node_netid];
        }
        
    } else if (conduit.$kind === 'node') {
        // For single conduits, add all connected peers to leave queue and close connections
        for (const peer_netid in conduit.$peer_dataconnection_table) {
            const dataconnection = conduit.$peer_dataconnection_table[peer_netid];
            if (dataconnection) {
                // Add to leave queue
                conduit.$event_queue.push({type: 'leave', node_netid: peer_netid});

                // Close the PeerJS connection, including one that is still connecting
                dataconnection.close();
            }
        }

        // Clear the peer table
        conduit.$peer_dataconnection_table = {};
        
    }
        
    // Remove this conduit's WeakRef from the set
    for (const conduitRef of conduitNetwork.open_conduits) {
        if (conduitRef.deref() === conduit) {
            conduitNetwork.open_conduits.delete(conduitRef);
            break;
        }
    }
}


/* Close all connections and reset to the uninitialized state. */
conduitNetwork.reset_conduits = function reset_conduits(preserve_id) {
    if (conduitNetwork.reconnect_timer) {
        clearTimeout(conduitNetwork.reconnect_timer);
        conduitNetwork.reconnect_timer = null;
    }

    // Close all open conduits
    for (const conduitRef of conduitNetwork.open_conduits) {
        const conduit = conduitRef.deref();
        if (conduit) {
            conduitNetwork.conduit_close(conduit);
        }
    }
    
    // Clear the open conduits set
    conduitNetwork.open_conduits.clear();
    
    // Clear the pending queue
    conduitNetwork.work_queue.length = 0;
    
    // Clear pending single connections
    conduitNetwork.listen_queue.length = 0;
    
    // Clear pending discovery connections
    conduitNetwork.pending_discovery_connections = {};

    // Stop hosting discovery servers. The table empties first so that the
    // 'disconnected' handler of each server ignores its own destruction.
    const discovery_server_array = Object.values(conduitNetwork.discovery_server_table);
    conduitNetwork.discovery_server_table = {};
    for (const server of discovery_server_array) {
        server.peer.destroy();
    }

    // Close the main peer connection if it exists
    if (conduitNetwork.peer) {
        conduitNetwork.peer.destroy();
        conduitNetwork.peer = null;
    }
    
    // Reset status but maybe allow the old node netid to persist
    conduitNetwork.status = 'uninitialized';
    conduitNetwork.game_uuid = null;
    if (! preserve_id) {
        conduitNetwork.node_netid = null;
    }
}


/* Returns a short text code that packs the connection state and history of this
   node and of `conduit`, which may be nil. A player reports the code and
   decode_conduit_diagnostic_code() unpacks it. The code is groups of
   DIAGNOSTIC_GROUP_LENGTH symbols separated by spaces, and its last symbol is a
   check symbol. */
conduitNetwork.get_conduit_diagnostic_code = function get_conduit_diagnostic_code(conduit) {
    const network = conduitNetwork.diagnostic;

    // A nil conduit and a conduit from conduit_listen() have no discovery history
    const diagnostic = (conduit && conduit.$diagnostic) ? conduit.$diagnostic : make_conduit_diagnostic();

    // Sampled after make_conduit_diagnostic() so that no elapsed time is negative
    const now = performance.now();
    const dataconnection_array = conduit ? Object.values(conduit.$peer_dataconnection_table) : [];

    /* Whole seconds from `start` to `end`. Null `start` is zero elapsed time, and
       null `end` is `unreached`. */
    function seconds(start, end, unreached) {
        return (start === null) ? 0 : (end === null) ? unreached : Math.floor((end - start) / 1000);
    }

    const packed = diagnostic_pack({
        layout: DIAGNOSTIC_LAYOUT,
        network_status: conduitNetwork.status,
        conduit_status: conduit ? conduit.status : 'none',
        peer_error: network.error_type || 'none',
        discovery_error: diagnostic.discovery_error,
        discovery_attempts: diagnostic.discovery_attempts,
        discovery_timeouts: diagnostic.discovery_timeouts,
        takeover_attempts: diagnostic.takeover_attempts,
        takeover_result: diagnostic.takeover_result,
        discovery_server: !! (conduit && conduitNetwork.discovery_server_table[conduit.netid]),
        ice_state: diagnostic.ice_state,
        ice_host: diagnostic.ice_host,
        ice_srflx: diagnostic.ice_srflx,
        ice_relay: diagnostic.ice_relay,
        public_address: diagnostic.public_address,
        signalling_seconds: seconds(network.init_time, network.open_time, Infinity),
        online_seconds: seconds(diagnostic.create_time, diagnostic.online_time, Infinity),
        elapsed_seconds: seconds(conduit ? diagnostic.create_time : null, now, Infinity),
        peer_count: dataconnection_array.length,
        open_peer_count: dataconnection_array.filter(function (dataconnection) { return dataconnection.open; }).length,
        browser: browserName,
        mobile: !! isMobile,
        quadplay_version: version,
        // The IDE and the loader treat a game without a version as version 0
        game_version: '' + (gameSource.json.version || 0)
    });

    // Least-significant symbol first, then the check symbol
    let symbols = '';
    for (let n = packed; n > 0n; n /= DIAGNOSTIC_BASE) {
        symbols += DIAGNOSTIC_ALPHABET[Number(n % DIAGNOSTIC_BASE)];
    }
    symbols += DIAGNOSTIC_ALPHABET[Number(packed % DIAGNOSTIC_CHECK_MODULUS)];

    return symbols.match(new RegExp('.{1,' + DIAGNOSTIC_GROUP_LENGTH + '}', 'g')).join(' ');
}


/* Returns a table of the values packed by get_conduit_diagnostic_code(), or nil
   when `code` is not a code, fails its check symbol, or has an unknown layout.
   Ignores whitespace in `code`. */
conduitNetwork.decode_conduit_diagnostic_code = function decode_conduit_diagnostic_code(code) {
    if (typeof code !== 'string') {
        return undefined;
    }

    const symbols = code.replace(/\s/g, '');
    if (symbols.length < 2) {
        return undefined;
    }

    let packed = 0n;
    for (let i = symbols.length - 2; i >= 0; --i) {
        const digit = DIAGNOSTIC_ALPHABET.indexOf(symbols[i]);
        if (digit === -1) {
            return undefined;
        }
        packed = packed * DIAGNOSTIC_BASE + BigInt(digit);
    }

    if (symbols[symbols.length - 1] !== DIAGNOSTIC_ALPHABET[Number(packed % DIAGNOSTIC_CHECK_MODULUS)]) {
        return undefined;
    }

    const field = diagnostic_unpack(packed);
    return (field.layout === DIAGNOSTIC_LAYOUT) ? field : undefined;
}




function netid_to_peerid(netid) {
    // Create a valid PeerJS ID using base64 encoding for reversibility
    // PeerJS IDs can contain alphanumeric characters, hyphens, and underscores
    const combined = netid + conduitNetwork.game_uuid;
    
    // Use base64 encoding and make it PeerJS-safe
    const encoded = btoa(combined)
        .replace(/\+/g, '-')    // Replace + with -
        .replace(/\//g, '_')    // Replace / with _
        .replace(/=/g, '');     // Remove padding =
    
    // Ensure it starts with a letter (prepend 'q' if it starts with a number)
    const validId = /^[a-zA-Z]/.test(encoded) ? encoded : 'q' + encoded;
    
    return validId;
}

// =============================================================================
// Helper functions not in the public API
// =============================================================================

// The diagnostic code layout that this file packs. Increment it with every change
// to DIAGNOSTIC_FIELD_ARRAY or to the packing of a field.
const DIAGNOSTIC_LAYOUT = 1;

// Base58: digits and letters without I, O, l, and o, which read as other symbols
const DIAGNOSTIC_ALPHABET = '0123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz';
const DIAGNOSTIC_BASE = BigInt(DIAGNOSTIC_ALPHABET.length);

// The check symbol is the packed value modulo the largest prime below the base. It
// detects one changed symbol, and two exchanged adjacent symbols of the packed value,
// unless the values of the two symbols differ by exactly the modulus.
const DIAGNOSTIC_CHECK_MODULUS = 53n;

const DIAGNOSTIC_GROUP_LENGTH = 5;

// A game version packs one base-13 digit per character: the index here plus one,
// so that no digit is zero. '?' is every character that is not a digit or a period.
const DIAGNOSTIC_VERSION_ALPHABET = '.0123456789?';
const DIAGNOSTIC_VERSION_BASE = BigInt(DIAGNOSTIC_VERSION_ALPHABET.length + 1);
const DIAGNOSTIC_VERSION_MAX_LENGTH = 12;

const DIAGNOSTIC_BOOLEAN = Object.freeze([false, true]);

/* The fixed-width fields of a diagnostic code, least-significant first. The game
   version follows them in the remaining high bits.

   - `values`: the field packs the index of its value in this array. A value that
     is not in the array packs as 'other'.
   - `pack` and `unpack`: convert the value to and from a non-negative integer.
   - Otherwise the field is a non-negative integer that saturates at its maximum.

   The saturated value of a `_seconds` field also means that the event did not occur. */
const DIAGNOSTIC_FIELD_ARRAY = Object.freeze([
    {name: 'layout', bits: 4},

    // conduitNetwork.status
    {name: 'network_status', bits: 2, values: ['uninitialized', 'pending', 'online', 'offline']},

    // conduit.status, or 'none' for a nil conduit
    {name: 'conduit_status', bits: 3, values: ['none', 'pending', 'online', 'offline', 'closed']},

    // Type of the most recent peer.js error on this node's peer since the page loaded
    {name: 'peer_error', bits: 4, values: ['none', 'browser-incompatible', 'disconnected', 'invalid-id', 'invalid-key', 'network', 'peer-unavailable', 'ssl-unavailable', 'server-error', 'socket-error', 'socket-closed', 'unavailable-id', 'webrtc', 'other']},

    // Type of the most recent error that ended an attempt to connect to the discovery server
    {name: 'discovery_error', bits: 3, values: ['none', 'peer-unavailable', 'negotiation-failed', 'connection-closed', 'other']},

    // Attempts to connect to the discovery server, and how many of them timed out
    {name: 'discovery_attempts', bits: 4},
    {name: 'discovery_timeouts', bits: 3},

    // Times this node volunteered as the discovery server, and the most recent result
    {name: 'takeover_attempts', bits: 3},
    {name: 'takeover_result', bits: 3, values: ['none', 'created', 'unavailable-id', 'network', 'other', 'hidden']},

    // True when this node is the discovery server
    {name: 'discovery_server', bits: 1, values: DIAGNOSTIC_BOOLEAN},

    // RTCPeerConnection.iceConnectionState of the most recent discovery attempt
    {name: 'ice_state', bits: 3, values: ['none', 'new', 'checking', 'connected', 'completed', 'disconnected', 'failed', 'closed']},

    // ICE candidate types that this node gathered for its discovery attempts
    {name: 'ice_host', bits: 1, values: DIAGNOSTIC_BOOLEAN},
    {name: 'ice_srflx', bits: 1, values: DIAGNOSTIC_BOOLEAN},
    {name: 'ice_relay', bits: 1, values: DIAGNOSTIC_BOOLEAN},

    // Public IPv4 address of this node from its server reflexive candidate, or '' when it gathered none
    {name: 'public_address', bits: 32,
     pack: function (address) {
         const part = address.split('.').map(Number);
         return (address === '') ? 0 : ((part[0] * 256 + part[1]) * 256 + part[2]) * 256 + part[3];
     },
     unpack: function (n) {
         return (n === 0) ? '' : [Math.floor(n / 16777216), Math.floor(n / 65536) % 256, Math.floor(n / 256) % 256, n % 256].join('.');
     }},

    // From conduitNetwork.init() to the signalling server connection
    {name: 'signalling_seconds', bits: 4},

    // From make_conduit() to the conduit status "online", and to this code
    {name: 'online_seconds', bits: 6},
    {name: 'elapsed_seconds', bits: 6},

    // Nodes in the conduit's peer table, and how many of their connections are open
    {name: 'peer_count', bits: 6},
    {name: 'open_peer_count', bits: 6},

    // `browserName` and `isMobile` from quadplay.html
    {name: 'browser', bits: 3, values: ['Browser', 'Chrome', 'Firefox', 'Safari', 'Edge']},
    {name: 'mobile', bits: 1, values: DIAGNOSTIC_BOOLEAN},

    // 'yyyy.mm.dd.hh' as the index of its hour in the mixed radix (year - 2026, month - 1,
    // day - 1, hour) with bases (74, 12, 31, 24). The years 2026 through 2099 are
    // 74 * 12 * 31 * 24 = 660,672 hours, which 20 bits index.
    {name: 'quadplay_version', bits: 20,
     pack: function (text) {
         const part = text.split('.').map(Number);
         return (((part[0] - 2026) * 12 + part[1] - 1) * 31 + part[2] - 1) * 24 + part[3];
     },
     unpack: function (n) {
         const pad = function (x) { return ('' + x).padStart(2, '0'); };
         return (2026 + Math.floor(n / (12 * 31 * 24))) + '.' + pad(Math.floor(n / (31 * 24)) % 12 + 1) + '.' + pad(Math.floor(n / 24) % 31 + 1) + '.' + pad(n % 24);
     }}
]);


/* The per-conduit history that get_conduit_diagnostic_code() reports. The names
   match DIAGNOSTIC_FIELD_ARRAY. `create_time` and `online_time` are
   performance.now() values. */
function make_conduit_diagnostic() {
    return {
        create_time: performance.now(),
        online_time: null,
        discovery_error: 'none',
        discovery_attempts: 0,
        discovery_timeouts: 0,
        takeover_attempts: 0,
        takeover_result: 'none',
        ice_state: 'none',
        ice_host: false,
        ice_srflx: false,
        ice_relay: false,
        public_address: ''
    };
}


/* Packs a table of DIAGNOSTIC_FIELD_ARRAY values and `game_version` into a BigInt */
function diagnostic_pack(field) {
    let packed = 0n;
    let shift = 0n;

    for (const entry of DIAGNOSTIC_FIELD_ARRAY) {
        const value = field[entry.name];
        let n;
        if (entry.pack) {
            n = entry.pack(value);
        } else if (entry.values) {
            const index = entry.values.indexOf(value);
            n = (index !== -1) ? index : entry.values.indexOf('other');
            if (n === -1) {
                throw new Error('Illegal value ' + value + ' for conduit diagnostic field ' + entry.name);
            }
        } else {
            n = Math.min(value, 2 ** entry.bits - 1);
        }

        packed |= BigInt(n) << shift;
        shift += BigInt(entry.bits);
    }

    // First character in the least-significant digit
    let version = 0n;
    for (let i = Math.min(field.game_version.length, DIAGNOSTIC_VERSION_MAX_LENGTH) - 1; i >= 0; --i) {
        const index = DIAGNOSTIC_VERSION_ALPHABET.indexOf(field.game_version[i]);
        version = version * DIAGNOSTIC_VERSION_BASE + BigInt(((index !== -1) ? index : DIAGNOSTIC_VERSION_ALPHABET.indexOf('?')) + 1);
    }

    return packed | (version << shift);
}


/* Inverse of diagnostic_pack() */
function diagnostic_unpack(packed) {
    const field = {};
    let rest = packed;

    for (const entry of DIAGNOSTIC_FIELD_ARRAY) {
        const n = Number(BigInt.asUintN(entry.bits, rest));
        rest >>= BigInt(entry.bits);
        field[entry.name] = entry.unpack ? entry.unpack(n) : entry.values ? entry.values[n] : n;
    }

    field.game_version = '';
    for (; rest > 0n; rest /= DIAGNOSTIC_VERSION_BASE) {
        field.game_version += DIAGNOSTIC_VERSION_ALPHABET[Number(rest % DIAGNOSTIC_VERSION_BASE) - 1];
    }

    return field;
}


/* Register an incoming peer connection and set up its handlers */
function register_incoming_connection(peerjs_dataconnection) {
    const peer_id = peerjs_dataconnection.peer;
    const from_netid = peerid_to_netid(peer_id);
    
    // Find the single conduit that should handle this connection using metadata
    let target_conduit = null;
    const metadata = peerjs_dataconnection.metadata;
    const conduit_netid = metadata ? metadata.conduit_netid : undefined;
    
    if (! conduit_netid) {
        conduitNetwork.log('No conduit_netid in connection metadata from:', peer_id);
        return;
    }
    
    // Check if this is a single conduit connection (references this node's own netid)
    if (conduit_netid === conduitNetwork.node_netid) {
        // The conduit receives events from now, and conduit_listen() delivers it to the game
        const conduit = create_conduit(from_netid);
        conduit.$peer_dataconnection_table[from_netid] = peerjs_dataconnection;
        peerjs_dataconnection.on('data', makeMessageHandler(conduit, from_netid));
        peerjs_dataconnection.on('close', makeCloseHandler(conduit, from_netid));
        peerjs_dataconnection.on('error', makeErrorHandler(conduit, from_netid));
        peerjs_dataconnection.on('open', makeNodeOpenHandler(conduit));
        conduitNetwork.listen_queue.push(conduit);
        return;
    }
    
    // Find the conduit with matching netid (for group conduits)
    for (const conduitRef of conduitNetwork.open_conduits) {
        const conduit = conduitRef.deref();
        if (conduit && conduit.netid === conduit_netid) {
            target_conduit = conduit;
            break;
        }
    }
    
    if (! target_conduit) {
        conduitNetwork.log('No conduit found for netid:', conduit_netid, 'from peer:', peer_id);
        return;
    }
    
    console.assert(! target_conduit.$peer_dataconnection_table[from_netid]);
    target_conduit.$event_queue.push({type: 'join', node_netid: from_netid});
    
    target_conduit.$peer_dataconnection_table[from_netid] = peerjs_dataconnection;
    peerjs_dataconnection.on('data', makeMessageHandler(target_conduit, from_netid));
    peerjs_dataconnection.on('close', makeCloseHandler(target_conduit, from_netid));
    peerjs_dataconnection.on('error', makeErrorHandler(target_conduit, from_netid));
}


/* 
   Attempt to connect to the discovery server for the given group netid.
   Handles all connection logic, timeouts, and fallback internally.
   */
function connect_to_discovery_server(conduit, group_netid) {
    if (conduit.$status === 'closed') {
        // A retry that was scheduled before the conduit closed
        return;
    }

    if (conduitNetwork.status !== 'online') {
        // peer.connect() requires the signalling server. The peer 'open' handler
        // runs the work queue when the signalling server connection returns.
        conduitNetwork.work_queue.push(function () {
            connect_to_discovery_server(conduit, group_netid);
        });
        return;
    }

    const hosted_server = hosted_discovery_server(group_netid);
    if (hosted_server) {
        // This node is the discovery server, so the conduit registers with it as a
        // remote client does, without a connection: it receives the list of the
        // other clients, and then joins the table that later clients receive.
        conduitNetwork.log('Registered with the discovery server on this node');
        const peer_list = Object.keys(hosted_server.client_table).filter(function (node_netid) {
            return node_netid !== conduitNetwork.node_netid;
        });

        // The other clients map to their connections. This node has no connection to itself.
        hosted_server.client_table[conduitNetwork.node_netid] = null;
        receive_peer_list(conduit, peer_list);
        return;
    }

    console.log('connect_to_discovery_server', group_netid);
    const discovery_server_peerjs_id = netid_to_peerid(group_netid);

    // Register this connection attempt in the pending table for centralized error handling
    conduitNetwork.pending_discovery_connections[discovery_server_peerjs_id] = conduit;

    // The connection to the discovery server
    const dataconnection = conduitNetwork.peer.connect(discovery_server_peerjs_id, {reliable: true, metadata: {}});
    conduit.$discovery_dataconnection = dataconnection;

    const diagnostic = conduit.$diagnostic;
    ++diagnostic.discovery_attempts;

    /* True while `dataconnection` is the conduit's attempt. A retry replaces it. */
    function isCurrentAttempt() {
        return (conduit.$status !== 'closed') && (conduit.$discovery_dataconnection === dataconnection);
    }

    const peerConnection = dataconnection.peerConnection;
    diagnostic.ice_state = peerConnection.iceConnectionState;

    function recordIceState() {
        if (isCurrentAttempt()) {
            diagnostic.ice_state = peerConnection.iceConnectionState;
        }
    }

    function recordIceCandidate(event) {
        // The event that ends gathering has no candidate
        if (! event.candidate || ! event.candidate.candidate) { return; }

        // RFC 5245 candidate-attribute:
        // foundation component transport priority address port "typ" type ...
        const part = event.candidate.candidate.split(' ');
        const address = part[4];
        const type = part[7];
        if (type === 'host' || type === 'srflx' || type === 'relay') {
            diagnostic['ice_' + type] = true;
        }

        // The server reflexive address is this node's public address. Record IPv4 only.
        if (type === 'srflx' && address.indexOf(':') === -1) {
            diagnostic.public_address = address;
        }
    }

    peerConnection.addEventListener('iceconnectionstatechange', recordIceState);
    peerConnection.addEventListener('icecandidate', recordIceCandidate);

    /* Close this attempt so that a retry can replace it */
    function abandonAttempt() {
        clearTimeout(timeoutId);

        // peer.js reports a failed negotiation before the state listener above runs,
        // and it removes the peerConnection when the remote peer leaves
        if (dataconnection.peerConnection) {
            diagnostic.ice_state = dataconnection.peerConnection.iceConnectionState;
        }

        conduit.$discovery_dataconnection = null;
        delete conduitNetwork.pending_discovery_connections[discovery_server_peerjs_id];
        dataconnection.close();
    }

    /* Volunteer this node as the discovery server, then run `callback(created)`
       as for launch_discovery_server(). */
    function volunteer(callback) {
        setTimeout(function discoveryServerTakeover() {
            if (conduit.$status === 'closed') {
                return;
            }

            ++diagnostic.takeover_attempts;
            launch_discovery_server(conduit, group_netid, callback);
        },
        // Wait a random amount of time before volunteering, since
        // every node in the network is going to try to reconnect and then set up
        // its own server when that fails. This reduces the contention for the takeover.
        Math.random() * conduitNetwork.DISCOVERY_SERVER_TAKEOVER_MAX_DELAY_SECONDS * 1000);
    }

    /* Re-attempt to connect to the discovery server, which may be on this node now */
    function reconnect() {
        setTimeout(function discoveryInitialReconnect() {
            connect_to_discovery_server(conduit, group_netid);
        }, conduitNetwork.DISCOVERY_INITIAL_RECONNECT_DELAY_SECONDS * 1000);
    }

    // Explicit timeout since PeerJS connections appear to sometimes hang without firing failure callbacks
    function discoveryTimeout() {
        if (! isCurrentAttempt() || dataconnection.open) {
            return;
        }

        ++diagnostic.discovery_timeouts;

        // The attempt stays alive while this node volunteers. The signalling server
        // accepts the group ID only when no discovery server is registered, so the
        // result distinguishes a missing discovery server from a slow connection.
        volunteer(function (created) {
            if (! isCurrentAttempt() || dataconnection.open) {
                return;
            }

            // peer.js removes dataconnection.peerConnection when the remote peer leaves
            const negotiating = dataconnection.peerConnection && (peerConnection.iceConnectionState !== 'new');

            if (created || ! negotiating) {
                // This node is now the discovery server, or the existing discovery
                // server has not answered the offer. Send a new offer.
                abandonAttempt();
                reconnect();
            } else {
                // A discovery server exists and negotiation with it is in progress
                timeoutId = setTimeout(discoveryTimeout, conduitNetwork.DISCOVERY_CONNECTION_TIMEOUT_SECONDS * 1000);
            }
        });
    }

    let timeoutId = setTimeout(discoveryTimeout, conduitNetwork.DISCOVERY_CONNECTION_TIMEOUT_SECONDS * 1000);

    // Success handler
    function onOpen() {
        clearTimeout(timeoutId);
        conduitNetwork.log('Connected to discovery server');

        // Remove from pending table since connection succeeded
        delete conduitNetwork.pending_discovery_connections[discovery_server_peerjs_id];

        // Set up the data handler to receive peer list
        dataconnection.on('data', function (peer_list) {
            receive_peer_list(conduit, peer_list);
        });
    }

    function onError(err) {
        // By the time that this error arrived, the connection attempt was no longer pending
        if (! isCurrentAttempt()) {
            console.log('Ignored discovery server error after the conduit closed or the attempt was replaced');
            return;
        }

        if (err.type === 'peer-unavailable' && hosted_discovery_server(group_netid)) {
            // This node's discovery server is registered under the group ID, so the
            // signalling server reported an offer that expired before the registration.
            console.log('Ignored peer-unavailable error for an offer that preceded this node\'s discovery server');
            return;
        }

        diagnostic.discovery_error = err.type;

        // Clean up the failure and try again
        abandonAttempt();

        if (conduitNetwork.status !== 'online') {
            conduitNetwork.log('Could not connect to discovery server because this node is offline. Scheduling connection retry.');
            // Queues another connection attempt for when the node comes online
            connect_to_discovery_server(conduit, group_netid);

        } else {
            conduitNetwork.log('Could not connect to discovery server because it does not exist. Attempting to launch the discovery server on this node and scheduling connection retry.');

            // Try to launch a discovery server, and then retry connection
            volunteer(reconnect);
        }
    }

    function onClose() {
        if (! isCurrentAttempt()) {
            console.log('Ignored discovery server connection close since the conduit closed or the attempt was replaced')
            return;
        }

        conduitNetwork.log('Discovery server connection closed');
        conduit.$discovery_dataconnection = null;

        // Try to reconnect to the discovery server, without a join packet
        connect_to_discovery_server(conduit, group_netid);
    }

    // Register the handlers with PeerJS. The node's peer routes a 'peer-unavailable'
    // error for the discovery server to $discovery_error_callback.
    conduit.$discovery_error_callback = onError;
    dataconnection.on('open', onOpen);
    dataconnection.on('error', onError);
    dataconnection.on('close', onClose);
}


/* Unregisters and destroys the discovery server that this node hosts for `group_netid`.
   Destroying the peer closes the discovery connection of every remote client, and each of
   them then looks for the next discovery server. Connections between nodes stay open. */
function release_discovery_server(group_netid) {
    const server = conduitNetwork.discovery_server_table[group_netid];
    const registered_here = conduitNetwork.node_netid in server.client_table;

    // The entry goes first so that the 'disconnected' handler of the server ignores its destruction
    delete conduitNetwork.discovery_server_table[group_netid];
    server.peer.destroy();

    // A conduit on this node that registered directly has no connection to
    // close, so start its search for the next discovery server here.
    for (const conduitRef of conduitNetwork.open_conduits) {
        const conduit = conduitRef.deref();
        if (registered_here && conduit && conduit.netid === group_netid && conduit.$status !== 'closed') {
            connect_to_discovery_server(conduit, group_netid);
        }
    }
}


/* Releases every discovery server on this node when the page becomes hidden or is
   unloaded. A hidden page can be suspended. iOS Safari fires 'visibilitychange' before it
   suspends a page, and fires it only then. A closed page closes its signalling socket, which
   releases its IDs. A suspended page keeps the socket open. 'pagehide' covers navigation
   and the back-forward cache. */
function register_page_listeners() {
    if (conduitNetwork.page_listener_registered) {
        return;
    }
    conduitNetwork.page_listener_registered = true;

    function releaseAll() {
        for (const group_netid of Object.keys(conduitNetwork.discovery_server_table)) {
            conduitNetwork.log(`Released discovery server for "<code>${group_netid}</code>" because the page is hidden`);
            release_discovery_server(group_netid);
        }
    }

    document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'hidden') {
            releaseAll();
        }
    });
    window.addEventListener('pagehide', releaseAll);
}


/* The discovery server for `group_netid` that this node hosts and that is registered
   with the signalling server, or undefined. */
function hosted_discovery_server(group_netid) {
    const server = conduitNetwork.discovery_server_table[group_netid];
    return (server && ! server.peer.disconnected) ? server : undefined;
}


/* Apply the list of the other nodes in the group, which the discovery server
   sends to a node that registers. The conduit becomes "online". */
function receive_peer_list(conduit, peer_list) {
    conduitNetwork.log('Received peer list from discovery server:', peer_list);
    // Connect to all peers that we don't already know about
    for (const node_netid of peer_list) {
        if (! conduit.$peer_dataconnection_table[node_netid]) {
            connect_to_peer(conduit, node_netid);
            // Enqueue join event for discovered peer
            conduit.$event_queue.push({type: 'join', node_netid: node_netid});
        }
    }

    // Change status when peer list arrives (even if empty)
    conduit.$status = 'online';
    if (conduit.$diagnostic.online_time === null) {
        conduit.$diagnostic.online_time = performance.now();
    }
    conduitNetwork.log('Conduit status changed to online. Connected to', peer_list.length, 'peers');
}


/* Helper function to connect to a peer and set up message handling. */
function connect_to_peer(conduit, node_netid) {
    let connection = conduit.$peer_dataconnection_table[node_netid];
    
    if (connection) {
        // Already connected
        return connection;
    }

    if (conduit.$status === 'closed') {
        // A connection that was queued before the conduit closed
        return undefined;
    }

    if (conduitNetwork.status !== 'online') {
        // peer.connect() requires the signalling server. The peer 'open' handler
        // runs the work queue when the signalling server connection returns.
        conduitNetwork.work_queue.push(function () {
            connect_to_peer(conduit, node_netid);
        });
        return undefined;
    }

    connection = conduitNetwork.peer.connect(netid_to_peerid(node_netid), {
        reliable: true,
        metadata: { conduit_netid: conduit.netid }
    });

    conduit.$peer_dataconnection_table[node_netid] = connection;
    connection.on('data', makeMessageHandler(conduit, node_netid));
    connection.on('close', makeCloseHandler(conduit, node_netid));
    connection.on('error', makeErrorHandler(conduit, node_netid));

    if (conduit.$kind === 'node') {
        connection.on('open', makeNodeOpenHandler(conduit));
    }

    return connection;
}


/* Helper function to launch a discovery server for the given group netid. After the
   attempt has either failed or succeeded, `callback(created)` is called once. `created`
   is true when this node became the discovery server. */
function launch_discovery_server(conduit, group_netid, callback) {
    if (document.visibilityState === 'hidden') {
        // The browser can suspend a hidden page at any time. A suspended discovery server
        // keeps the group ID and does not answer joining nodes, so a hidden page never
        // volunteers. The conduit continues to look for a discovery server on another node.
        conduit.$diagnostic.takeover_result = 'hidden';
        if (callback) { callback(false); }
        return;
    }

    conduitNetwork.log(`Attempting to create discovery server for "<code>${group_netid}</code>"`);

    const server = {
        peer: new Peer(netid_to_peerid(group_netid)),
        client_table: {}
    };

    // True after 'open' or the first error has reported the result to the callback
    let reported = false;

    server.peer.on('open', function (peerjs_id) {
        void peerjs_id;
        reported = true;

        if (conduit.$status === 'closed' || document.visibilityState === 'hidden') {
            // The conduit closed, the network reset, or the page became hidden while this
            // server was registering. Release the group ID so that the next node to volunteer receives it.
            server.peer.destroy();
            if (conduit.$status !== 'closed') {
                // The conduit of the hidden page continues to look for a discovery server
                conduit.$diagnostic.takeover_result = 'hidden';
                if (callback) { callback(false); }
            }
            return;
        }

        conduitNetwork.discovery_server_table[group_netid] = server;
        conduit.$diagnostic.takeover_result = 'created';
        conduitNetwork.log(`Successfully created discovery server for "<code>${group_netid}</code>"`);
        if (callback) { callback(true); }
    });

    server.peer.on('error', function(err) {
        if (err.type === 'unavailable-id') {
            conduitNetwork.log('Failed to create discovery server - ID already taken');
        } else {
            conduitNetwork.log('Discovery server error:', err);
        }

        if (! reported) {
            reported = true;
            conduit.$diagnostic.takeover_result = err.type;
            if (callback) { callback(false); }
        }
    });

    server.peer.on('disconnected', function () {
        if (conduitNetwork.discovery_server_table[group_netid] !== server) {
            // This server never registered, or reset_conduits() is destroying it
            return;
        }

        // The server lost the signalling server, which every new node needs to reach it.
        // Stop hosting. Destroying the peer closes the connection of every remote client,
        // and each of them then looks for the next discovery server.
        conduitNetwork.log(`Discovery server for "<code>${group_netid}</code>" lost the signalling server`);
        release_discovery_server(group_netid);
    });

    server.peer.on('connection', function(connection) {
        connection.on('open', function() {
            // Send the new client the list of OTHER client netids
            connection.send(Object.keys(server.client_table));

            // Record this peer to send to others in the future (use netid as key)
            server.client_table[peerid_to_netid(connection.peer)] = connection;
        });

        connection.on('close', function() {
            // The client left, so clean up
            delete server.client_table[peerid_to_netid(connection.peer)];
        });

        connection.on('error', function(err) {
            conduitNetwork.log('Discovery server client connection error:', err);
            delete server.client_table[peerid_to_netid(connection.peer)];
        });
    });
}


// Lost signalling server
function handle_network_disconnection() {
    // Set network status to offline
    conduitNetwork.status = 'offline';

    if (conduitNetwork.reconnect_timer === null) {
        conduitNetwork.reconnect_timer = setInterval(function() {
            if (conduitNetwork.status === 'offline') {
                conduitNetwork.peer.reconnect();
            } else {
                conduitNetwork.log('Received timer callback for reconnecting while not offline');
                clearInterval(conduitNetwork.reconnect_timer);
                conduitNetwork.reconnect_timer = null;
            }
        }, conduitNetwork.NETWORK_RECONNECT_DELAY_SECONDS * 1000);
    }
}


// Reconnected to signalling server
function handle_network_reconnection() {
    // Set network status to online
    conduitNetwork.status = 'online';

    if (conduitNetwork.reconnect_timer !== null) {
        clearInterval(conduitNetwork.reconnect_timer);
        conduitNetwork.reconnect_timer = null;
    }
}


/* A node conduit has a single connection, and is "online" while that connection is open */
function makeNodeOpenHandler(conduit) {
    return function () {
        if (conduit.$status === 'pending') {
            conduit.$status = 'online';
            conduit.$diagnostic.online_time = performance.now();
        }
    };
}


function makeErrorHandler(conduit, node_netid) {
    return function(err) {
        conduitNetwork.log('Peer connection error:', err, 'for peer:', node_netid);
        delete conduit.$peer_dataconnection_table[node_netid];
        if (conduit.$kind === 'node') {
            // A node conduit closes when its single connection fails
            conduit.$status = 'closed';
        }
    };
}


function makeMessageHandler(conduit, node_netid) {
    return function (data) {
        conduit.$event_queue.push({
            type: 'message',
            node_netid: node_netid,
            data: deserialize(data, quadplaySerializeUntransform)
        });
    };
}


function makeCloseHandler(conduit, node_netid) {
    return function() {
        delete conduit.$peer_dataconnection_table[node_netid];
        conduit.$event_queue.push({type: 'leave', node_netid: node_netid});
        if (conduit.$kind === 'node') {
            // A node conduit closes when the other node closes its single connection
            conduit.$status = 'closed';
        }
    };
}


function peerid_to_netid(peerid) {
    try {
        // Reverse the transformation from netid_to_peerid
        let encoded = peerid;
        
        // Remove the 'q' prefix if it was added
        if (encoded.startsWith('q') && encoded.length > 1 && /^[0-9]/.test(encoded.charAt(1))) {
            encoded = encoded.substring(1);
        }
        
        // Restore base64 format
        const base64 = encoded
            .replace(/-/g, '+')     // Restore + from -
            .replace(/_/g, '/')     // Restore / from _
            + '==='.substring(0, (4 - encoded.length % 4) % 4); // Add padding
        
        // Decode and extract netid
        const combined = atob(base64);
        const netid = combined.substring(0, combined.length - conduitNetwork.game_uuid.length);
        
        return netid;
    } catch {
        // If decoding fails, fall back to stored netid
        return conduitNetwork.node_netid || '';
    }
}

// =============================================================================
// DEBUG-ONLY FUNCTION EXPORTS - BREAK API ABSTRACTION
// =============================================================================
// These expose internal helper functions for debugging purposes only.

conduitNetwork.debug_peerid_to_netid = peerid_to_netid;
conduitNetwork.debug_netid_to_peerid = netid_to_peerid;

}
