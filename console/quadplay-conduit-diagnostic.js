/* Copyright 2026 Shmuel Ravensky, 2019-2025 Morgan McGuire. LGPL 3.0 License */

/* The conduit diagnostic code: conduitNetwork.get_conduit_diagnostic_code() and
   conduitNetwork.decode_conduit_diagnostic_code(). Loads after quadplay-conduit.js,
   which defines conduitNetwork and keeps the history that the code packs.
   tools/decode_conduit_error runs this file to decode a code, so this file is the
   single definition of the code layout. */

"use strict";

// The diagnostic code layout that this file packs. Increment it with every change
// to DIAGNOSTIC_FIELD_ARRAY or to the packing of a field.
const DIAGNOSTIC_LAYOUT = 3;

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
    {name: 'takeover_result', bits: 3, values: ['none', 'created', 'unavailable-id', 'network', 'other', 'hidden', 'reached']},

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

    // Other members of a group conduit. Members without an open connection use the relay.
    {name: 'member_count', bits: 6},

    // conduitNetwork.mapping
    {name: 'mapping', bits: 3, values: ['untested', 'testing', 'independent', 'dependent', 'unknown']},

    // Connections of this conduit to other nodes that did not open within LINK_TIMEOUT_SECONDS
    {name: 'link_failures', bits: 3},

    // Joining nodes whose connection to the discovery server on this node did not open
    {name: 'failed_joins', bits: 3},

    // 'given' when this conduit handed off the discovery server to another node, 'received'
    // when the discovery server handed off to this conduit
    {name: 'handoff', bits: 2, values: ['none', 'given', 'received']},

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
        public_address: '',
        link_failures: 0,
        handoff: 'none'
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
    const server = conduit ? conduitNetwork.discovery_server_table[conduit.netid] : undefined;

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
        discovery_server: !! server,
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
        member_count: conduit ? Object.keys(conduit.$member_table).length : 0,
        mapping: conduitNetwork.mapping,
        link_failures: diagnostic.link_failures,
        failed_joins: server ? server.failed_join_count : 0,
        handoff: diagnostic.handoff,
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
