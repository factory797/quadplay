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

    // Result of test_nat_mapping(): 'untested', 'testing', 'independent', 'dependent', or 'unknown'.
    // 'dependent' means that the NAT of this node maps one local socket to a different public
    // address or port for each destination. Such a node fails to connect to many other nodes,
    // so it volunteers as the discovery server later than other nodes.
    mapping: 'untested',

    // Server reflexive public IPv4 address from test_nat_mapping(), or null. With `mapping`,
    // it identifies the network of this node for the record of a failure as the discovery server.
    public_address: null,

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

    // The connections that this node opened with peer.connect(). When an offer arrives from a
    // node to which this node has its own offer, register_incoming_connection() identifies
    // that offer with this set.
    offered_dataconnection_set: new WeakSet(),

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

    // Times that a discovery attempt whose ICE negotiation has started receives another
    // DISCOVERY_CONNECTION_TIMEOUT_SECONDS before the node abandons it. ICE can stay in
    // 'checking' for 30 seconds when the two NATs block each other, and also after the
    // discovery server has moved to another node.
    DISCOVERY_NEGOTIATION_MAX_EXTENSIONS: 1,

    // Added to the volunteer delay of a node whose mapping is 'dependent' and of a conduit that
    // handed off the discovery server, so that other nodes win the takeover. Larger than
    // DISCOVERY_SERVER_TAKEOVER_MAX_DELAY_SECONDS so that the two delay ranges do not overlap.
    DISCOVERY_SERVER_DEFERRED_DELAY_SECONDS: 2.0,

    // Added to the volunteer delay of a node whose network is the recorded network of its
    // failure as the discovery server. Equal to DISCOVERY_SERVER_TAKEOVER_MAX_DELAY_SECONDS +
    // DISCOVERY_SERVER_DEFERRED_DELAY_SECONDS so that a failure, which is evidence, outweighs
    // a 'dependent' mapping, which is a prediction.
    DISCOVERY_SERVER_FAILED_DELAY_SECONDS: 3.0,

    // Time after a member of the group opens a connection to a node that has not registered,
    // during which that node leaves the group ID to the member. The discovery server hands off
    // to the member in this time, which takes three messages on open connections and one
    // registration with the signalling server.
    PROBE_HANDOFF_SECONDS: 4,

    // quadplayStorage key of the network on which this node failed as the discovery server
    FAILED_SERVER_STORAGE_KEY: 'conduitFailedServerNetwork',

    // A connection between two nodes of a group that is not open after this time counts as
    // a link failure in the reachability report of the conduit. The connection stays, so a slow
    // connection can still open. Larger than DISCOVERY_CONNECTION_TIMEOUT_SECONDS because a
    // false failure moves the discovery server needlessly.
    LINK_TIMEOUT_SECONDS: 6,

    // STUN servers at different IP addresses for test_nat_mapping(), and the time limit of the test
    MAPPING_TEST_STUN_URL_ARRAY: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'],
    MAPPING_TEST_TIMEOUT_SECONDS: 3,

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
    test_nat_mapping();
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

        // group: maps the netid of each other member to true. A member without an open
        // connection in $peer_dataconnection_table receives messages through the discovery server.
        $member_table: {},

        // Serialized messages from conduit_send() while the conduit is 'pending', in send order
        $send_queue: [],

        // group: maps the netid of a member to the serialized messages that have no path to
        // that member yet, in send order
        $member_queue_table: {},

        // Defined by connect_to_discovery_server to abstract the many cases where discovery fails
        $discovery_error_callback: null,

        // True after this conduit handed off the discovery server on this node to another node.
        // The conduit then volunteers late, and the discovery server never hands off to it.
        $handed_off: false,

        // True after this conduit accepted a handoff and before its discovery connection
        // closes. The close means that the discovery server released the group ID.
        $handoff_accepted: false,

        // group: the `probe` value of the 'handoff' message that this conduit accepted. True when
        // the discovery server chose this node because it reached a node that failed to join.
        $handoff_probe: false,

        // group: performance.now() of the most recent open of a direct connection while this
        // conduit was 'pending', or null. A member of the group opens a connection to a
        // 'pending' conduit when the discovery server probes it.
        $reached_time: null,

        // History reported by get_conduit_diagnostic_code()
        $diagnostic: make_conduit_diagnostic()
    };

    Object.defineProperty(conduit, 'netid', {value: netid, writable: false});

    // If the network itself is offline, mask the conduit's status and just report
    // it as offline as well. This simplifies state management when restoring a connection.
    Object.defineProperty(conduit, 'status', {get() {
        return (conduitNetwork.status === 'offline') ? 'offline' : conduit.$status;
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
    // Both functions put their work in the work queue while the signalling server is not online.
    // If this is a group connection, connect to the discovery server for this netid. It will have
    // the peerjs ID that is the group's ID.
    if (conduit.$kind === 'group') {
        connect_to_discovery_server(conduit, conduit.netid);
    } else if (conduit.netid.startsWith("node_netid")) {
        // Set up keepalive if needed
        // TODO: Test whether PeerJS close handlers fire reliably when connections are abruptly closed.
        // If not, implement periodic ping/pong keepalive mechanism for single conduits.
        connect_to_peer(conduit, conduit.netid);
    } else {
        throw Error(`Illegal netid: "${conduit.netid}"`);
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
        if (target.$status === 'pending') {
            // Sent when the conduit becomes 'online'
            target.$send_queue.push(packet);
        } else if (target.$kind === 'group') {
            send_to_group(target, packet);
        } else {
            // The single connection of a node conduit
            for (const dataconnection of Object.values(target.$peer_dataconnection_table)) {
                if (dataconnection.open) {
                    dataconnection.send(packet);
                }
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

        if (event.type === 'message') {
            if (message_handler) { message_handler(event.data, (conduit.$kind === 'node') ? conduit.netid : event.node_netid, conduit); }
        } else {
            // 'join' or 'leave'
            const handler = (event.type === 'join') ? join_handler : leave_handler;
            if (handler) { handler(event.node_netid, conduit); }
        }
    }
}

conduitNetwork.conduit_close = function conduit_close(conduit) {
    // Conduit was still alive, update it to offline
    conduit.$status = 'closed';
    
    if (conduit.$kind === 'group') {
        // For group conduits, add all members to leave queue and close connections
        for (const peer_netid in conduit.$member_table) {
            conduit.$event_queue.push({type: 'leave', node_netid: peer_netid});
        }
        conduit.$member_table = {};

        for (const dataconnection of Object.values(conduit.$peer_dataconnection_table)) {
            // Close the PeerJS connection, including one that is still connecting
            dataconnection.close();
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
            announce_membership(server, 'leave', conduitNetwork.node_netid);
        }
        
    } else if (conduit.$kind === 'node') {
        // For single conduits, add all connected peers to leave queue and close connections
        for (const peer_netid in conduit.$peer_dataconnection_table) {
            // Add to leave queue
            conduit.$event_queue.push({type: 'leave', node_netid: peer_netid});

            // Close the PeerJS connection, including one that is still connecting
            conduit.$peer_dataconnection_table[peer_netid].close();
        }

        // Clear the peer table
        conduit.$peer_dataconnection_table = {};
        
    }
        
    // Remove this conduit's WeakRef from the set
    for (const conduitRef of conduitNetwork.open_conduits) {
        // A Set allows deletion of the current element during iteration
        if (conduitRef.deref() === conduit) {
            conduitNetwork.open_conduits.delete(conduitRef);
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

    // Stop hosting discovery servers. The conduits are closed, so no conduit on this
    // node starts a new discovery attempt.
    release_all_discovery_servers();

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



function netid_to_peerid(netid) {
    // Create a valid PeerJS ID using base64 encoding for reversibility
    // PeerJS IDs can contain alphanumeric characters, hyphens, and underscores
    // Use base64 encoding and make it PeerJS-safe
    const encoded = btoa(netid + conduitNetwork.game_uuid)
        .replace(/\+/g, '-')    // Replace + with -
        .replace(/\//g, '_')    // Replace / with _
        .replace(/=/g, '');     // Remove padding =

    // Ensure it starts with a letter (prepend 'q' if it starts with a number)
    return /^[a-zA-Z]/.test(encoded) ? encoded : 'q' + encoded;
}

// =============================================================================
// Helper functions not in the public API
// =============================================================================


/* Register an incoming peer connection and set up its handlers */
function register_incoming_connection(peerjs_dataconnection) {
    const peer_id = peerjs_dataconnection.peer;
    const from_netid = peerid_to_netid(peer_id);
    
    // Find the single conduit that should handle this connection using metadata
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
        register_node_link(conduit, from_netid, peerjs_dataconnection);
        conduitNetwork.listen_queue.push(conduit);
        return;
    }

    const target_conduit = find_group_conduit(conduit_netid);
    if (! target_conduit) {
        conduitNetwork.log('No conduit found for netid:', conduit_netid, 'from peer:', peer_id);
        return;
    }
    
    const existing = target_conduit.$peer_dataconnection_table[from_netid];
    if (existing && ! existing.open && conduitNetwork.offered_dataconnection_set.has(existing)) {
        // The two nodes offered to each other at the same time: a probe, and the first connection
        // of a node that registered late. Both keep the offer of the node with the lower netid
        //. peer.js reports a 'webrtc' error on the node's peer for a connection that
        // closes during negotiation, and that error resets every conduit. So neither node
        // closes a connection here.
        if (conduitNetwork.node_netid < from_netid) {
            // This node's offer stays. The other node closes the incoming connection when it opens.
            return;
        }
        existing.on('open', function () { existing.close(); });
    }

    // Any other earlier connection to `from_netid` ended on that node, which then offered
    // again. register_group_link() replaces it.
    add_member(target_conduit, from_netid);
    register_group_link(target_conduit, from_netid, peerjs_dataconnection);
}


/* Adds `node_netid` to the members of the group conduit `conduit`, with a 'join' event */
function add_member(conduit, node_netid) {
    if (conduit.$status !== 'closed' && ! conduit.$member_table[node_netid]) {
        conduit.$member_table[node_netid] = true;
        conduit.$event_queue.push({type: 'join', node_netid: node_netid});
    }
}


/* Removes `node_netid` from the members of the group conduit `conduit`, with a 'leave' event */
function remove_member(conduit, node_netid) {
    if (conduit.$status !== 'closed' && conduit.$member_table[node_netid]) {
        delete conduit.$member_table[node_netid];
        delete conduit.$member_queue_table[node_netid];
        conduit.$event_queue.push({type: 'leave', node_netid: node_netid});
    }
}


/* Registers a direct connection between the group conduit `conduit` and the node `node_netid`.
   The node is a member from the time that the connection opens. The caller adds a node that is
   a member before then: a node in a peer list, and a node that offered the connection. A probe
   connection adds the node only when it opens.
   A node that leaves the group closes its open connections, so the close of a connection that
   had opened removes the member. A connection that fails before it opens removes only the
   connection, and a member then receives messages through the discovery server. */
function register_group_link(conduit, node_netid, dataconnection) {
    conduit.$peer_dataconnection_table[node_netid] = dataconnection;

    // A server 'leave' can remove the member while this connection negotiates, so 'open' adds it again
    let opened = false;
    dataconnection.on('open', function () {
        opened = true;
        if (conduit.$status === 'pending') {
            // A member reached this node before it registered, so expects_handoff() is true
            conduit.$reached_time = performance.now();
        }
        add_member(conduit, node_netid);
        flush_member_queue(conduit, node_netid);
    });
    dataconnection.on('data', makeMessageHandler(conduit, node_netid));

    function removeLink() {
        if (conduit.$peer_dataconnection_table[node_netid] !== dataconnection) {
            // A newer connection to the same member replaced this one
            return;
        }
        delete conduit.$peer_dataconnection_table[node_netid];
        if (opened) {
            remove_member(conduit, node_netid);
        }
    }

    dataconnection.on('close', removeLink);
    dataconnection.on('error', function (err) {
        conduitNetwork.log('Peer connection error:', err, 'for peer:', node_netid);
        removeLink();
    });
    watch_link(conduit, dataconnection);
}


/* Sends the serialized `packet` to every member of the group conduit `conduit`: on the open
   direct connection to the member, or through the discovery server. */
function send_to_group(conduit, packet) {
    const relay_netid_array = [];
    const relay_open = has_relay_path(conduit);
    for (const node_netid of Object.keys(conduit.$member_table)) {
        const dataconnection = conduit.$peer_dataconnection_table[node_netid];
        const member_queue = conduit.$member_queue_table[node_netid];
        if (member_queue) {
            // Earlier messages to this member wait for a path, so this one waits behind them
            member_queue.push(packet);
        } else if (dataconnection && dataconnection.open) {
            dataconnection.send(packet);
        } else if (relay_open) {
            relay_netid_array.push(node_netid);
        } else {
            // The discovery server is moving or reconnecting, so the relay has no path
            conduit.$member_queue_table[node_netid] = [packet];
        }
    }

    if (relay_netid_array.length > 0) {
        send_relay(conduit, relay_netid_array, packet);
    }
}


/* True when the group conduit `conduit` can send through its discovery server */
function has_relay_path(conduit) {
    const discovery_dataconnection = conduit.$discovery_dataconnection;
    return Boolean(hosted_discovery_server(conduit.netid)) || Boolean(discovery_dataconnection && discovery_dataconnection.open);
}


/* Sends `packet` to the members in `to_netid_array` through the discovery server. Requires has_relay_path(conduit). */
function send_relay(conduit, to_netid_array, packet) {
    const server = hosted_discovery_server(conduit.netid);
    if (server) {
        deliver_relay(server, conduit.netid, conduitNetwork.node_netid, to_netid_array, packet);
    } else {
        conduit.$discovery_dataconnection.send({type: 'relay', to: to_netid_array, packet: packet});
    }
}


/* Sends the queued messages of the member `node_netid` in order, on the open direct connection
   or through the discovery server. Keeps the queue while neither path exists. */
function flush_member_queue(conduit, node_netid) {
    const member_queue = conduit.$member_queue_table[node_netid];
    if (! member_queue) {
        return;
    }

    const dataconnection = conduit.$peer_dataconnection_table[node_netid];
    if (dataconnection && dataconnection.open) {
        for (const packet of member_queue) { dataconnection.send(packet); }
    } else if (has_relay_path(conduit)) {
        for (const packet of member_queue) { send_relay(conduit, [node_netid], packet); }
    } else {
        return;
    }
    delete conduit.$member_queue_table[node_netid];
}


/* Delivers a message from `from_netid` that the discovery server `server` relays to each
   registered node in `to_netid_array`. The conduit on this node receives it locally. */
function deliver_relay(server, group_netid, from_netid, to_netid_array, packet) {
    for (const node_netid of to_netid_array) {
        if (node_netid === conduitNetwork.node_netid) {
            const conduit = find_group_conduit(group_netid);
            if (conduit) {
                receive_relayed(conduit, from_netid, packet);
            }
        } else {
            const connection = server.client_table[node_netid];
            if (connection && connection.open) {
                connection.send({type: 'relay', from: from_netid, packet: packet});
            }
        }
    }
}


/* Queues a message that the discovery server relayed from the member `from_netid` to the
   open conduit `conduit` */
function receive_relayed(conduit, from_netid, packet) {
    add_member(conduit, from_netid);
    makeMessageHandler(conduit, from_netid)(packet);
}


/* Sends `{type, node_netid}` ('join' or 'leave') to every registered node of the discovery
   server `server` other than `node_netid`, and applies it to the conduit on this node. Only a
   registered server announces. release_discovery_server() unregisters the server before it
   destroys it, so members keep each other during a handoff. */
function announce_membership(server, type, node_netid) {
    if (hosted_discovery_server(server.group_netid) !== server) {
        return;
    }

    for (const client_netid of Object.keys(server.client_table)) {
        const connection = server.client_table[client_netid];
        if (client_netid !== node_netid && connection && connection.open) {
            connection.send({type: type, node_netid: node_netid});
        }
    }

    const conduit = find_group_conduit(server.group_netid);
    if (conduit && node_netid !== conduitNetwork.node_netid) {
        receive_membership(conduit, type, node_netid);
    }
}


/* Applies a 'join' or 'leave' announcement from the discovery server to `conduit`. A member
   with an open direct connection stays until that connection closes. */
function receive_membership(conduit, type, node_netid) {
    if (type === 'join') {
        add_member(conduit, node_netid);
        // The member is registered with the discovery server, so the relay delivers to it
        flush_member_queue(conduit, node_netid);
    } else {
        remove_unlinked_member(conduit, node_netid);
    }
}


/* Removes the member `node_netid` from `conduit` when no direct connection to it is open.
   A member with an open direct connection stays until that connection closes. */
function remove_unlinked_member(conduit, node_netid) {
    const dataconnection = conduit.$peer_dataconnection_table[node_netid];
    if (! (dataconnection && dataconnection.open)) {
        remove_member(conduit, node_netid);
    }
}


/* The netids registered with the discovery server `server` other than `node_netid` */
function other_client_list(server, node_netid) {
    return Object.keys(server.client_table).filter(function (client_netid) { return client_netid !== node_netid; });
}


/* Calls `on_failure()` once if `dataconnection` fails or is not open after
   `timeout_seconds`. The connection stays, so a slow connection can still open. */
function watch_connection(dataconnection, timeout_seconds, on_failure) {
    let reported = false;

    function report() {
        if (! reported && ! dataconnection.open) {
            reported = true;
            on_failure();
        }
    }

    const timeoutId = setTimeout(report, timeout_seconds * 1000);
    dataconnection.on('open', function () { clearTimeout(timeoutId); });
    dataconnection.on('error', report);
}


/* Counts a connection of a group conduit to another node that does not open as a
   link failure, and reports the new count to the discovery server. */
function watch_link(conduit, dataconnection) {
    watch_connection(dataconnection, conduitNetwork.LINK_TIMEOUT_SECONDS, function () {
        // peer.js removes the peerConnection when either node closes the connection. A node
        // that left during negotiation is no evidence of a failure. A failed negotiation
        // reports its error before that removal, so it counts.
        if (conduit.$status !== 'closed' && dataconnection.peerConnection) {
            ++conduit.$diagnostic.link_failures;
            report_reachability(conduit);
        }
    });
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
        const peer_list = other_client_list(hosted_server, conduitNetwork.node_netid);

        // The other clients map to their connections. This node has no connection to itself.
        hosted_server.client_table[conduitNetwork.node_netid] = null;
        announce_membership(hosted_server, 'join', conduitNetwork.node_netid);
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
        // address is part[4] and type is part[7]
        const part = event.candidate.candidate.split(' ');
        if (part[7] === 'host' || part[7] === 'srflx' || part[7] === 'relay') {
            diagnostic['ice_' + part[7]] = true;
        }

        // The server reflexive address is this node's public address. Record IPv4 only.
        if (part[7] === 'srflx' && part[4].indexOf(':') === -1) {
            diagnostic.public_address = part[4];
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
            launch_discovery_server(conduit, group_netid, false, callback);
        },
        // Wait a random amount of time before volunteering, since
        // every node in the network is going to try to reconnect and then set up
        // its own server when that fails. This reduces the contention for the takeover.
        // A node that is a poor discovery server waits longer, so that other nodes win.
        (Math.random() * conduitNetwork.DISCOVERY_SERVER_TAKEOVER_MAX_DELAY_SECONDS +
         ((conduitNetwork.mapping === 'dependent' || conduit.$handed_off) ? conduitNetwork.DISCOVERY_SERVER_DEFERRED_DELAY_SECONDS : 0) +
         (has_failed_server_record() ? conduitNetwork.DISCOVERY_SERVER_FAILED_DELAY_SECONDS : 0)) * 1000);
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

            if (created || ! negotiating || extension_count >= conduitNetwork.DISCOVERY_NEGOTIATION_MAX_EXTENSIONS) {
                // This node is now the discovery server, the existing discovery server has
                // not answered the offer, or negotiation has not finished in the extended time.
                // Send a new offer.
                abandonAttempt();
                reconnect();
            } else {
                // A discovery server exists and negotiation with it is in progress
                ++extension_count;
                timeoutId = setTimeout(discoveryTimeout, conduitNetwork.DISCOVERY_CONNECTION_TIMEOUT_SECONDS * 1000);
            }
        });
    }

    let timeoutId = setTimeout(discoveryTimeout, conduitNetwork.DISCOVERY_CONNECTION_TIMEOUT_SECONDS * 1000);
    let extension_count = 0;

    // Success handler
    function onOpen() {
        clearTimeout(timeoutId);
        conduitNetwork.log('Connected to discovery server');

        // Remove from pending table since connection succeeded
        delete conduitNetwork.pending_discovery_connections[discovery_server_peerjs_id];

        dataconnection.on('data', function (message) {
            receive_discovery_message(conduit, dataconnection, message);
        });
        report_reachability(conduit);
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

        if (conduit.$handoff_accepted) {
            // The discovery server released the group ID for this node. Volunteer
            // without the random delay, and then register with the result.
            const probe_chosen = conduit.$handoff_probe;
            conduit.$handoff_accepted = false;
            conduit.$handoff_probe = false;
            ++diagnostic.takeover_attempts;
            launch_discovery_server(conduit, group_netid, probe_chosen, function (created) {
                if (created) {
                    diagnostic.handoff = 'received';
                }
                connect_to_discovery_server(conduit, group_netid);
            });
            return;
        }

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
    const conduit = find_group_conduit(group_netid);
    if (registered_here && conduit) {
        connect_to_discovery_server(conduit, group_netid);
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

    document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'hidden') {
            release_all_discovery_servers();
        }

        // The discovery server never hands off to a hidden page
        report_all_reachability();
    });
    window.addEventListener('pagehide', release_all_discovery_servers);
}


/* Releases every discovery server that this node hosts */
function release_all_discovery_servers() {
    for (const group_netid of Object.keys(conduitNetwork.discovery_server_table)) {
        conduitNetwork.log(`Released discovery server for "<code>${group_netid}</code>"`);
        release_discovery_server(group_netid);
    }
}


/* Sets conduitNetwork.mapping. One RTCPeerConnection gathers server reflexive candidates
   from the two STUN servers in MAPPING_TEST_STUN_URL_ARRAY, which have different IP
   addresses. The browser sends both STUN requests from the same local socket, so two
   different public address and port pairs for one local socket mean that the NAT maps
   by destination: 'dependent'. One pair is 'independent'. No server reflexive candidate,
   one pair at the time limit, or two pairs that may come from two hidden local sockets, is
   'unknown'. The test measures the mapping of the NAT only. A NAT that filters incoming
   packets by source also blocks some connections. */
function test_nat_mapping() {
    if (typeof RTCPeerConnection === 'undefined') {
        // WebRTC is disabled in this browser. peer.js reports 'browser-incompatible' for
        // the node's peer, and the network status becomes 'offline'.
        conduitNetwork.mapping = 'unknown';
        return;
    }

    conduitNetwork.mapping = 'testing';
    conduitNetwork.public_address = null;
    const peerConnection = new RTCPeerConnection({
        iceServers: conduitNetwork.MAPPING_TEST_STUN_URL_ARRAY.map(function (url) { return {urls: url}; })
    });

    // Maps 'raddr:rport' of a local socket to the Set of its public 'address:port' pairs.
    // Browsers that hide local addresses report raddr 0.0.0.0, which puts every socket in one entry.
    const public_table = {};

    // Local UDP sockets, from the host candidates. With hidden local addresses, two public pairs
    // in one entry of public_table identify the mapping only when the node has one socket.
    let host_count = 0;

    function finish(complete) {
        if (peerConnection.signalingState === 'closed') {
            // Finished already
            return;
        }
        clearTimeout(timeoutId);
        peerConnection.close();

        const pair_count_array = Object.values(public_table).map(function (pair_set) { return pair_set.size; });

        // Every pair is 'address:port' with an IPv4 address. A 'dependent' NAT gives several ports for one address.
        const pair_array = Object.values(public_table).flatMap(function (pair_set) { return Array.from(pair_set); });
        conduitNetwork.public_address = (pair_array.length > 0) ? pair_array[0].split(':')[0] : null;
        conduitNetwork.mapping =
            pair_count_array.some(function (count) { return count > 1; }) ? ((('0.0.0.0:0' in public_table) && host_count > 1) ? 'unknown' : 'dependent') :
            (complete && pair_count_array.length > 0) ? 'independent' :
            'unknown';
        conduitNetwork.log('NAT mapping:', conduitNetwork.mapping);
        report_all_reachability();
    }

    peerConnection.addEventListener('icecandidate', function (event) {
        if (! event.candidate) {
            // Gathering is complete
            finish(true);
            return;
        }

        // RFC 5245 candidate-attribute:
        // foundation component transport priority address port "typ" type ["raddr" address "rport" port] ...
        const part = event.candidate.candidate.split(' ');
        const raddr_index = part.indexOf('raddr');
        if (part[7] === 'host' && part[2].toLowerCase() === 'udp' && part[4].indexOf(':') === -1) {
            // An IPv4 address or a hidden '.local' name
            ++host_count;
        } else if (part[7] === 'srflx' && part[4].indexOf(':') === -1 && raddr_index !== -1) {
            const base = part[raddr_index + 1] + ':' + part[raddr_index + 3];
            (public_table[base] = public_table[base] || new Set()).add(part[4] + ':' + part[5]);
        }
    });

    const timeoutId = setTimeout(function () { finish(false); }, conduitNetwork.MAPPING_TEST_TIMEOUT_SECONDS * 1000);

    // A data channel makes the offer request ICE candidates
    peerConnection.createDataChannel('mapping');
    peerConnection.createOffer().then(function (offer) {
        return peerConnection.setLocalDescription(offer);
    });
}


/* The network of this node as a string of its public address and mapping, or null while
   test_nat_mapping() has not finished */
function current_network() {
    if (['untested', 'testing'].includes(conduitNetwork.mapping)) {
        return null;
    }
    return conduitNetwork.public_address + ' ' + conduitNetwork.mapping;
}


/* Records the current network as a network on which this node failed as the discovery server */
function record_failed_server() {
    const network = current_network();
    if (network !== null) {
        quadplayStorage.setItem(conduitNetwork.FAILED_SERVER_STORAGE_KEY, network);
    }
}


/* True when this node failed as the discovery server on its current network */
function has_failed_server_record() {
    const network = current_network();
    return (network !== null) && (quadplayStorage.getItem(conduitNetwork.FAILED_SERVER_STORAGE_KEY) === network);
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

    // A member that is missing from the list left while this node had no registration
    for (const node_netid of Object.keys(conduit.$member_table)) {
        if (! peer_list.includes(node_netid)) { remove_unlinked_member(conduit, node_netid); }
    }

    // Connect to all peers that we don't already know about
    for (const node_netid of peer_list) {
        add_member(conduit, node_netid);
        if (! conduit.$peer_dataconnection_table[node_netid]) {
            connect_to_peer(conduit, node_netid);
        }
    }

    // Change status when peer list arrives (even if empty)
    conduit.$status = 'online';
    if (conduit.$diagnostic.online_time === null) {
        conduit.$diagnostic.online_time = performance.now();
    }
    conduitNetwork.log('Conduit status changed to online. Connected to', peer_list.length, 'peers');

    // The nodes in the peer list are registered with the discovery server, so the relay delivers to them
    for (const node_netid of peer_list) {
        flush_member_queue(conduit, node_netid);
    }
    for (const packet of conduit.$send_queue.splice(0)) {
        send_to_group(conduit, packet);
    }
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
    conduitNetwork.offered_dataconnection_set.add(connection);

    if (conduit.$kind === 'node') {
        register_node_link(conduit, node_netid, connection);
    } else {
        register_group_link(conduit, node_netid, connection);
    }

    return connection;
}


/* True while a member of the group that reached the group conduit `conduit` before it
   registered can receive the discovery server by a handoff. The node leaves the group ID to
   that member for this time. */
function expects_handoff(conduit) {
    return conduit.$status === 'pending' && conduit.$reached_time !== null &&
        performance.now() - conduit.$reached_time < conduitNetwork.PROBE_HANDOFF_SECONDS * 1000;
}


/* Helper function to launch a discovery server for the given group netid. After the
   attempt has either failed or succeeded, `callback(created)` is called once. `created`
   is true when this node became the discovery server. `probe_chosen` is true when this
   node accepted a handoff that followed a probe. */
function launch_discovery_server(conduit, group_netid, probe_chosen, callback) {
    console.assert(typeof probe_chosen === 'boolean', 'launch_discovery_server() needs probe_chosen');
    if (document.visibilityState === 'hidden') {
        // The browser can suspend a hidden page at any time. A suspended discovery server
        // keeps the group ID and does not answer joining nodes, so a hidden page never
        // volunteers. The conduit continues to look for a discovery server on another node.
        conduit.$diagnostic.takeover_result = 'hidden';
        if (callback) { callback(false); }
        return;
    }

    if (expects_handoff(conduit)) {
        // The discovery server hands off to the member that reached this node. This node
        // would host a discovery server that the nodes which failed to reach it cannot join.
        conduit.$diagnostic.takeover_result = 'reached';
        if (callback) { callback(false); }
        return;
    }

    conduitNetwork.log(`Attempting to create discovery server for "<code>${group_netid}</code>"`);

    const server = {
        peer: new Peer(netid_to_peerid(group_netid)),
        group_netid: group_netid,

        // Maps the netid of each registered node to its connection, or to null for this node
        client_table: {},

        // Maps the netid of a registered remote node to its most recent 'report' message
        report_table: {},

        // Joining nodes whose connection to this server did not open
        failed_join_count: 0,

        // Maps the netid of a node whose join failed, and that has not registered since, to true.
        // The server hands off to a client that reaches such a node.
        failed_join_table: {},

        // The netid of the node that this server sent a 'handoff' message, or null
        handoff_netid: null,

        // True when the previous discovery server handed off to this node because this node
        // reached a node that failed to join. That evidence outranks the score, which is a
        // prediction, so evaluate_handoff() leaves this server in place.
        probe_chosen: probe_chosen
    };

    // True after 'open' or the first error has reported the result to the callback
    let reported = false;

    server.peer.on('open', function (peerjs_id) {
        void peerjs_id;
        reported = true;

        const hidden = document.visibilityState === 'hidden';
        if (conduit.$status === 'closed' || hidden || expects_handoff(conduit)) {
            // The conduit closed, the network reset, the page became hidden, or a member reached
            // this node while this server was registering. Release the group ID so that the next
            // node to volunteer receives it.
            server.peer.destroy();
            if (conduit.$status !== 'closed') {
                // The conduit continues to look for a discovery server on another node
                conduit.$diagnostic.takeover_result = hidden ? 'hidden' : 'reached';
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

    server.peer.on('connection', function (connection) {
        register_discovery_client(server, group_netid, connection);
    });
}


/* Handles a connection from a joining node to the discovery server `server` on this node.

   Protocol on the connection, after it opens:
   - server to node `{type: 'peer_list', peer_list}`: the netids of the other registered nodes
   - node to server `{type: 'report', mapping, link_failures, handed_off, hidden}`: on open, and after each change
   - server to node `{type: 'handoff', probe}`: asks the node to become the discovery server.
     `probe` is true when the request follows a 'reached' message from the node.
   - node to server `{type: 'handoff_accept'}`: the server then releases the group ID, which
     closes every client connection; the node volunteers when its connection closes
   - node to server `{type: 'handoff_decline'}`: from a hidden page, after a report; the server
     chooses again
   - node to server `{type: 'relay', to, packet}` and server to node `{type: 'relay', from, packet}`:
     a serialized message between members without an open direct connection
   - server to node `{type: 'join', node_netid}` and `{type: 'leave', node_netid}`: registrations
     of other nodes
   - server to node `{type: 'probe', node_netid}`: `node_netid` failed to join; the node tries a
     direct connection to it
   - node to server `{type: 'reached', node_netid}`: the direct connection of the node to
     `node_netid` is open; the server hands off to the first node that reports */
function register_discovery_client(server, group_netid, connection) {
    const node_netid = peerid_to_netid(connection.peer);

    if (node_netid === conduitNetwork.node_netid) {
        // An offer that this node sent to the group ID before it registered. The signalling
        // server stored the offer and delivered it after the registration. This node registered directly.
        connection.close();
        return;
    }

    // A failed join is a failure between this node and the joining node. A node that
    // registered through another connection abandoned this one, which is no failure.
    watch_connection(connection, conduitNetwork.DISCOVERY_CONNECTION_TIMEOUT_SECONDS, function () {
        const registered = server.client_table[node_netid];
        if (hosted_discovery_server(group_netid) === server && ! (registered && registered.open)) {
            ++server.failed_join_count;
            const remote_netid_array = Object.keys(server.client_table).filter(function (netid) { return netid !== conduitNetwork.node_netid; });
            if (remote_netid_array.length === 0) {
                // Every joining node failed to reach this server. evaluate_handoff() chooses only
                // among nodes that reached it, so releasing the group ID starts a new takeover.
                record_failed_server();
                conduitNetwork.log(`Released the discovery server for "<code>${group_netid}</code>" because no node reached it`);
                release_discovery_server(group_netid);
            } else {
                start_probe(server, node_netid);
            }
        }
    });

    connection.on('open', function () {
        // An earlier connection of the same node can still be registered, so the list excludes the node
        connection.send({type: 'peer_list', peer_list: other_client_list(server, node_netid)});
        server.client_table[node_netid] = connection;
        delete server.failed_join_table[node_netid];
        announce_membership(server, 'join', node_netid);
    });

    connection.on('data', function (message) {
        if (message.type === 'relay') {
            if (hosted_discovery_server(group_netid) === server) {
                deliver_relay(server, group_netid, node_netid, message.to, message.packet);
            }
        } else if (message.type === 'report') {
            server.report_table[node_netid] = message;
            evaluate_handoff(group_netid);
        } else if (message.type === 'handoff_accept') {
            if (node_netid === server.handoff_netid && hosted_discovery_server(group_netid) === server) {
                const conduit = find_group_conduit(group_netid);
                if (conduit) {
                    conduit.$handed_off = true;
                    conduit.$diagnostic.handoff = 'given';
                }
                conduitNetwork.log(`Handed off the discovery server for "<code>${group_netid}</code>" to "<code>${node_netid}</code>"`);
                release_discovery_server(group_netid);
            }
        } else if (message.type === 'handoff_decline') {
            if (node_netid === server.handoff_netid) {
                // The node's report before this message excludes it from the next choice
                server.handoff_netid = null;
                evaluate_handoff(group_netid);
            }
        } else if (message.type === 'reached') {
            // The first report for a node whose join failed starts the handoff. A later report,
            // and a report for the probe of an earlier discovery server, change nothing.
            if (hosted_discovery_server(group_netid) === server && server.handoff_netid === null &&
                server.failed_join_table[message.node_netid] && accepts_handoff(server, node_netid)) {
                request_handoff(server, node_netid, true);
            }
        } else {
            throw new Error('Illegal discovery message type: ' + message.type);
        }
    });

    function removeClient() {
        if (server.client_table[node_netid] !== connection) {
            // An abandoned connection of a node that registered through another connection
            return;
        }

        delete server.client_table[node_netid];
        delete server.report_table[node_netid];
        announce_membership(server, 'leave', node_netid);
        if (server.handoff_netid === node_netid) {
            // The node left before it accepted, so ask the next best node
            server.handoff_netid = null;
            evaluate_handoff(group_netid);
        }
    }

    connection.on('close', removeClient);
    connection.on('error', function (err) {
        conduitNetwork.log('Discovery server client connection error:', err);
        removeClient();
    });
}


/* Handles a message from the discovery server on the discovery connection of `conduit`.
   See register_discovery_client() for the protocol. */
function receive_discovery_message(conduit, dataconnection, message) {
    if (message.type === 'relay') {
        receive_relayed(conduit, message.from, message.packet);
    } else if (message.type === 'join' || message.type === 'leave') {
        receive_membership(conduit, message.type, message.node_netid);
    } else if (message.type === 'peer_list') {
        receive_peer_list(conduit, message.peer_list);
    } else if (message.type === 'handoff') {
        if (document.visibilityState === 'hidden') {
            // Only a visible page hosts a discovery server. The report tells the server that
            // this page is hidden before the decline asks the server to choose again.
            report_reachability(conduit);
            dataconnection.send({type: 'handoff_decline'});
        } else {
            // The server releases the group ID when it receives the acceptance,
            // and the close of this connection then starts the takeover
            console.assert(typeof message.probe === 'boolean', 'handoff message without probe');
            conduit.$handoff_accepted = true;
            conduit.$handoff_probe = message.probe;
            dataconnection.send({type: 'handoff_accept'});
        }
    } else if (message.type === 'probe') {
        probe_node(conduit, message.node_netid);
    } else {
        throw new Error('Illegal discovery message type: ' + message.type);
    }
}


/* Records that `node_netid` failed to join the discovery server `server`, and asks each client
   that can receive a handoff to try a direct connection to that node. The server hands off to
   the first client that sends 'reached'. */
function start_probe(server, node_netid) {
    server.failed_join_table[node_netid] = true;
    for (const client_netid of Object.keys(server.client_table)) {
        // accepts_handoff() requires an open registration, and the registration of `node_netid`
        // is closed, so every probe goes to another node
        if (accepts_handoff(server, client_netid)) {
            server.client_table[client_netid].send({type: 'probe', node_netid: node_netid});
        }
    }
}


/* Tries a direct connection from the group conduit `conduit` to `node_netid`, a node that
   failed to join the discovery server. Sends 'reached' to the discovery server when the
   connection is open. The discovery server then hands off to this node, so that the next
   offer of `node_netid` to the group ID arrives at a node that it reaches. */
function probe_node(conduit, node_netid) {
    if (node_netid === conduitNetwork.node_netid) {
        throw new Error('Illegal probe of this node from the discovery server');
    }

    if (conduit.$status === 'closed' || conduitNetwork.status !== 'online') {
        // peer.connect() requires the signalling server. The discovery server sends another
        // probe when `node_netid` fails to join again.
        return;
    }

    // The discovery server probes a registered client, and the peer list is its first message
    console.assert(conduit.$status === 'online', 'probe on a conduit that has no peer list');

    function reportReached() {
        // The discovery server can move while the connection negotiates. A discovery server
        // without a failed join of `node_netid` ignores the report, and sends its own probe
        // when that node fails to join it.
        const discovery_dataconnection = conduit.$discovery_dataconnection;
        if (conduit.$status !== 'closed' && discovery_dataconnection && discovery_dataconnection.open) {
            discovery_dataconnection.send({type: 'reached', node_netid: node_netid});
        }
    }

    const existing = conduit.$peer_dataconnection_table[node_netid];
    if (existing && existing.open) {
        reportReached();
    } else {
        // A connection that is negotiating reports when it opens. Each probe of that connection
        // adds one report, and the discovery server acts on the first.
        (existing || connect_to_peer(conduit, node_netid)).on('open', reportReached);
    }
}


/* An open group conduit on this node for `group_netid`, or undefined */
function find_group_conduit(group_netid) {
    for (const conduitRef of conduitNetwork.open_conduits) {
        const conduit = conduitRef.deref();
        if (conduit && conduit.netid === group_netid && conduit.$status !== 'closed') {
            return conduit;
        }
    }
    return undefined;
}


/* Lower is a better discovery server. An observed failure to connect outweighs the
   mapping, which only predicts failures. */
function reachability_score(mapping, failure_count) {
    return ((failure_count > 0) ? 2 : 0) + ((mapping === 'dependent') ? 1 : 0);
}


/* Sends the reachability of `conduit` to its discovery server. The discovery server
   on this node receives it directly. */
function report_reachability(conduit) {
    if (conduit.$kind !== 'group' || conduit.$status === 'closed') {
        return;
    }

    if (hosted_discovery_server(conduit.netid)) {
        evaluate_handoff(conduit.netid);
        return;
    }

    const dataconnection = conduit.$discovery_dataconnection;
    if (dataconnection && dataconnection.open) {
        dataconnection.send({
            type: 'report',
            mapping: conduitNetwork.mapping,
            link_failures: conduit.$diagnostic.link_failures,
            handed_off: conduit.$handed_off,
            hidden: document.visibilityState === 'hidden'
        });
    }
}


/* Reports the reachability of every group conduit, and evaluates the discovery
   servers on this node that have no conduit on this node */
function report_all_reachability() {
    for (const conduitRef of conduitNetwork.open_conduits) {
        const conduit = conduitRef.deref();
        if (conduit) {
            report_reachability(conduit);
        }
    }
    for (const group_netid of Object.keys(conduitNetwork.discovery_server_table)) {
        evaluate_handoff(group_netid);
    }
}


/* True when the discovery server `server` can hand off to its client `node_netid`: the
   connection of the client is open, and its most recent report says that its conduit did
   not hand off and that its page is visible. */
function accepts_handoff(server, node_netid) {
    const connection = server.client_table[node_netid];
    const report = server.report_table[node_netid];
    return Boolean(connection && connection.open && report && ! report.handed_off && ! report.hidden);
}


/* Sends a 'handoff' message from the discovery server `server` to its client `node_netid`.
   `probe` is true when the client reached a node that failed to join, and false when the
   client has the best score. The server makes one handoff request at a time. The request
   ends when the client accepts, declines, or leaves. */
function request_handoff(server, node_netid, probe) {
    console.assert(server.handoff_netid === null, 'a handoff request is outstanding');
    conduitNetwork.log(`Asking "<code>${node_netid}</code>" to take over the discovery server for "<code>${server.group_netid}</code>"`);
    server.handoff_netid = node_netid;
    server.client_table[node_netid].send({type: 'handoff', probe: probe});
}


/* Sends a 'handoff' message to the registered node that is the best discovery server, when
   it is better than this node. A node that handed off, whose page is hidden, or whose mapping
   test has not finished, is never chosen. The scores stay the same after a failed join. The
   server then hands off to a client that reaches the joining node (start_probe). A server
   that a probe chose stays, because a client with a better score did not reach the joining
   node. */
function evaluate_handoff(group_netid) {
    const server = hosted_discovery_server(group_netid);
    if (! server || server.handoff_netid !== null || server.probe_chosen) {
        return;
    }

    const own_conduit = find_group_conduit(group_netid);
    let best_netid = null;
    let best_score = reachability_score(conduitNetwork.mapping, own_conduit ? own_conduit.$diagnostic.link_failures : 0);

    for (const node_netid of Object.keys(server.report_table)) {
        const report = server.report_table[node_netid];
        const score = reachability_score(report.mapping, report.link_failures);
        // A node without a mapping result has not shown that it is a good discovery server
        if (accepts_handoff(server, node_netid) && ! ['untested', 'testing'].includes(report.mapping) && score < best_score) {
            best_netid = node_netid;
            best_score = score;
        }
    }

    if (best_netid !== null) {
        request_handoff(server, best_netid, false);
    }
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


/* Registers the single connection of the node conduit `conduit` to the node `node_netid`.
   The conduit is "online" while that connection is open, and "closed" after the connection
   closes or fails. */
function register_node_link(conduit, node_netid, dataconnection) {
    conduit.$peer_dataconnection_table[node_netid] = dataconnection;
    dataconnection.on('data', makeMessageHandler(conduit, node_netid));
    dataconnection.on('open', function () {
        if (conduit.$status === 'pending') {
            conduit.$status = 'online';
            conduit.$diagnostic.online_time = performance.now();
            // Messages from conduit_send() while 'pending', in send order
            for (const packet of conduit.$send_queue.splice(0)) { dataconnection.send(packet); }
        }
    });
    dataconnection.on('close', function () {
        delete conduit.$peer_dataconnection_table[node_netid];
        if (conduit.$status !== 'closed') {
            // conduit_close() pushed the 'leave' event already
            conduit.$event_queue.push({type: 'leave', node_netid: node_netid});
            conduit.$status = 'closed';
        }
    });
    dataconnection.on('error', function (err) {
        conduitNetwork.log('Peer connection error:', err, 'for peer:', node_netid);
        delete conduit.$peer_dataconnection_table[node_netid];
        conduit.$status = 'closed';
    });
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


function peerid_to_netid(peerid) {
    try {
        // Reverse the transformation from netid_to_peerid.
        // Remove the 'q' prefix if it was added
        const encoded = (peerid.startsWith('q') && /^[0-9]/.test(peerid.charAt(1))) ? peerid.substring(1) : peerid;

        // Restore base64 format, then decode and extract netid
        const combined = atob(encoded
            .replace(/-/g, '+')     // Restore + from -
            .replace(/_/g, '/')     // Restore / from _
            + '==='.substring(0, (4 - encoded.length % 4) % 4)); // Add padding

        return combined.substring(0, combined.length - conduitNetwork.game_uuid.length);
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
