"use strict";
/** Called from visualizeModes(). 
 
    Attempts to resolve intersections if
    these arrays of points cross each other. Treats them as polylines
    for simpler intersection determination even though we actually
    render using quadratic beziers. These could be subdivided if more
    accuracy was important, but since this function is only used for
    some layout heuristics, that is not currently justified. */
function resolveModeGraphEdgeIntersection(pointsA, dirA, pointsB, dirB) {
    // dirA/B are +/-1 for the iteration direction. If positive, then
    // the shared endpoint (at which to swap) is at index 0, otherwise
    // it is at index n
    // Compare all sublines
    let intersect = false;
    for (let i = 0; (i < pointsA.length - 1) && ! intersect; ++i) {
        for (let j = 0; (j < pointsB.length - 1) && ! intersect; ++j) {
            intersect = linesIntersect(pointsA[i], pointsA[i + 1], pointsB[j], pointsB[j + 1]);
        } // j
    } // i

    if (intersect) {
        // Indices of the points nearest the shared node
        const a = (dirA === 1) ? 0 : pointsA.length - 1;
        const b = (dirB === 1) ? 0 : pointsB.length - 1;

        // Swap two end points
        const temp = pointsA[a]; pointsA[a] = pointsB[b]; pointsB[b] = temp;

        // Remove any intermediate point that comes immediately before these
        // end points in a curve. This is an attempt to straighten the line
        // near the shared node while avoiding creating collisions with other nodes.
        if (pointsA.length > 2) { pointsA.splice(a + dirA, 1) }
        if (pointsB.length > 2) { pointsB.splice(b + dirB, 1) }
    }
}


/** Returns true if line segment AC intersects BD */
function linesIntersect(A, C, B, D) {
    // Simplified from https://github.com/pgkelley4/line-segments-intersect/blob/master/js/line-segments-intersect.js
    // by ignoring the parallel cases
    
    const dA = QRuntime.$sub(C, A);
    const dB = QRuntime.$sub(D, B);
    const diff = QRuntime.$sub(B, A);

    const numerator = QRuntime.cross(diff, dA);
    const denominator = QRuntime.cross(dA, dB);

    if (Math.max(Math.abs(denominator), Math.abs(numerator)) < 1e-10) {
        // Parallel cases
        return false;
    }

    const u = numerator / denominator;
    const t = QRuntime.cross(diff, dB) / denominator;

    // Intersect within the segments
    return (t >= 0) && (t <= 1) && (u >= 0) && (u <= 1);
}

/** Convert a source location (url and line number) to a mode graph edge ID */
function sourceLocationToModeGraphEdgeId(url, lineNumber) {
    return (!url) ?
        'mode_graph_edge_start' :
        `mode_graph_edge_${url.replace(/[^A-Za-z0-9_\-\.]/g, '_')}_${lineNumber}`;
}

/** Convert a mode name to a mode graph mode ID */
function modeNameToModeGraphModeId(modeName) {
    return `mode_graph_mode_${modeName.replace(/[^A-Za-z0-9_\-\.]/g, '_')}`;
}

/* Size of a mode node in the mode graph. The Play node is 1.3 times larger. */
const MODE_GRAPH_NODE_WIDTH = 120, MODE_GRAPH_NODE_HEIGHT = 28;

/* SVG filters for the mode graph */
const MODE_GRAPH_SVG_DEFS = `<defs><filter id="shadow"><feDropShadow dx="0" dy="2" stdDeviation="2" y="-25%" height="150%" flood-opacity="0.5" filterUnits="userSpaceOnUse"/></filter>
<filter id="outerglow">
<feDropShadow dx="0" dy="0" stdDeviation="0.5" flood-opacity="1.0" flood-color="#302b2b" filterUnits="userSpaceOnUse"/>
<feDropShadow dx="0" dy="0" stdDeviation="1" flood-opacity="1.0" flood-color="#302b2b" filterUnits="userSpaceOnUse"/>
<feDropShadow dx="0" dy="0" stdDeviation="1" flood-opacity="1.0" flood-color="#302b2b" filterUnits="userSpaceOnUse"/>
<feDropShadow dx="0" dy="0" stdDeviation="2" flood-opacity="1.0" flood-color="#302b2b" filterUnits="userSpaceOnUse"/>
</filter>

<filter id="whiteglow" filterUnits="userSpaceOnUse" x="-50%" y="-50%" width="200%" height="200%">
  <feFlood flood-color="white" flood-opacity="5" result="white"/>
  <feGaussianBlur in="SourceGraphic" stdDeviation="12" result="blur"/>
  <feComposite in="white" in2="blur" operator="in" result="whiteBlur"/>
  <feComposite in="SourceGraphic" in2="whiteBlur" operator="over"/>
</filter>

<filter id="whiteglow-edge" filterUnits="userSpaceOnUse" x="-50%" y="-50%" width="200%" height="200%">
  <feFlood flood-color="white" flood-opacity="5" result="white"/>
  <feGaussianBlur in="SourceGraphic" stdDeviation="6" result="blur"/>
  <feComposite in="white" in2="blur" operator="in" result="whiteBlur"/>
  <feComposite in="SourceGraphic" in2="whiteBlur" operator="over"/>
</filter>
</defs>`;


/** Generates an SVG visualization of the game's mode graph.

Key assumptions:
- gameSource.modes contains all game modes with their names and URLs
- gameSource.json.start_mode is set to a valid mode name
- fileContents contains the source code for all modes
- dagre library is loaded

Global state dependencies:
- Reads: gameSource, fileContents
- Writes: modeEditor.innerHTML
- May call: setErrorStatus() if start mode is missing or invalid mode references found

The visualization uses a color scheme based on node position in the graph,
with special handling for the 'Play' mode node. Edge colors are inherited
from their source nodes.
*/
function visualizeModes(modeEditor) {
    const nodeArray = modeGraphNodes();
    if (! nodeArray) { return; }

    const graph = layoutModeGraph(nodeArray);
    computeGraphLayoutBounds(graph);
    uncrossModeGraphEdges(graph);

    // Render the mode graph to SVG
    let svg = `<svg class="modeGraph" width=${graph._label.width + 40} height=${graph._label.height + 60} viewbox="-20 -30 ${graph._label.width + 40} ${graph._label.height + 100}" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">`;
    svg += MODE_GRAPH_SVG_DEFS;

    graph.edges().forEach(function (e, i) {
        svg += modeGraphEdgeSVG(graph, e, i);
    });

    // Nodes on top of everything
    graph.nodes().forEach(function (v) {
        svg += modeGraphNodeSVG(graph.node(v));
    });

    modeEditor.innerHTML = svg + '</svg>';
}


/* The nodes of the mode graph, one per mode other than the system modes, each with the
   array of its outgoing edges from set_mode, push_mode, and reset_game. Returns undefined
   and sets the error status when the start mode is missing or a mode change names a
   nonexistent mode. */
function modeGraphNodes() {
    // Get nodes
    const nodeArray = [], nodeTable = {};
    let startNode = null;
    for (const mode of gameSource.modes) {
        // Skip system modes
        if (mode.name[0] === '$') { continue; }

        const isStart = (gameSource.json.start_mode === mode.name);
        const node = {name: mode.name, label: mode.name, edgeArray:[], isStart:isStart};
        if (isStart) { startNode = node; }
        nodeArray.push(node);
        nodeTable[mode.name] = node;
    }

    if (! startNode) {
        setErrorStatus('No start mode specified.');
        return undefined;
    }

    const setModeRegexp = /\b(set_mode|push_mode)\s*\(([^,_)]+)(?:.*)\)(?:\s*because\s*"([^"\n]*)")?/g;
    const reset_gameRegexp = /\breset_game\s*\(.*\)(?:\s*because\s*"([^"\n]*)")?/g;

    // Get edges for each node
    for (const mode of gameSource.modes) {
        const name = mode.name.replace(/^.*\/|\*/g, '');
        // Skip system modes
        if (name[0] === '$') { continue; }
        const code = fileContents[mode.url];

        const edgeArray = nodeTable[name].edgeArray;
        for (let match = setModeRegexp.exec(code), lineNumber = 1, lastIndex = 0; 
            match;
            match = setModeRegexp.exec(code)) {
            
            // Count newlines between last match and current match so that we can assign a line number
            lineNumber += (code.slice(lastIndex, match.index).match(/\n/g) || []).length;
            lastIndex = match.index;

            const to = nodeTable[match[2]];
            if (! to) {
                setErrorStatus(mode.url + ': set_mode to nonexistent mode ' + match[2]);
                return undefined;
            }
            edgeArray.push({to: to, label: match[3], type: match[1], url: mode.url, lineNumber: lineNumber});
        } // for each set_mode statement

        // Don't bother using efficient line number 
        for (let match = reset_gameRegexp.exec(code); match; match = reset_gameRegexp.exec(code)) {
            edgeArray.push({to: startNode, label: match[1], type: 'reset_game', url: mode.url, lineNumber: code.substring(0, match.index).split('\n').length});
        } // for each set_mode statement
    } // for each mode

    return nodeArray;
}


/* The dagre graph of the mode graph nodes in `nodeArray`, laid out, with a $START node that
   has an edge to the start mode */
function layoutModeGraph(nodeArray) {
    // dagre API: https://github.com/dagrejs/graphlib/wiki/API-Reference#graph-api
    const graph = new dagre.graphlib.Graph({directed:true, multigraph:true});
    // https://github.com/dagrejs/dagre/wiki#configuring-the-layout
    graph.setGraph({rankdir: 'TB', ranksep: 70});
    graph.setDefaultEdgeLabel(function() { return {}; });

    // Add the $START node
    graph.setNode('$START', {
        label: '$START',
        width: MODE_GRAPH_NODE_WIDTH,
        height: MODE_GRAPH_NODE_HEIGHT,
        isStart: true
    });

    let edgeId = 0;
    for (const node of nodeArray) {
        // Make the play node a little larger than the others
        const scale = (node.label === 'Play') ? 1.3 : 1.0;
        graph.setNode(node.name,
                      {label:    node.label,
                       width:    scale * MODE_GRAPH_NODE_WIDTH,
                       height:   scale * MODE_GRAPH_NODE_HEIGHT,
                       isStart:  node.isStart,
                       mode:     gameSource.modes.find(mode => mode.name === node.label)});

        // Add edge from $START to the start mode
        if (node.isStart) {
            graph.setEdge('$START', node.name,
                {label: '',
                 width: 20,
                 height: 10,
                 labelpos: 'c'
                }, 'edge' + edgeId);
            ++edgeId;
        }

        for (const edge of node.edgeArray) {
            graph.setEdge(node.name, edge.to.name,
                          {label:     edge.label,
                           width:     edge.label ? edge.label.length * 5 : 0,
                           height:    10,
                           labelpos:  'c',
                           bidir:     (edge.type === 'push_mode'),
                           url:       edge.url,
                           lineNumber:edge.lineNumber
                          }, 'edge' + edgeId);
            ++edgeId;
        }
    }
    
    // Compute layout on the mode graph
    dagre.layout(graph);
    return graph;
}


/* If there are two edges that share a node which cross each other
   when rendered, see if swapping their rendering endpoints eliminates
   the crossing. This tends to occur because incoming edges always
   go to the bottom of nodes and outgoing edges always go to the top. */
function uncrossModeGraphEdges(graph) {
    graph.nodes().forEach(function(n) {
        const edges = graph.nodeEdges(n);
        edges.forEach(function(e1) {
            const edge1 = graph.edge(e1);
            edges.forEach(function(e2) {
                const edge2 = graph.edge(e2);
                // Only perform comparisons one way; use the Y axis to arbitrarily distingish order
                if ((e1 !== e2) && (edge1.points[0].y < edge2.points[0].y)) {
                    resolveModeGraphEdgeIntersection(edge1.points, (e1.v === n) ? 1 : -1, edge2.points, (e2.v === n) ? 1 : -1);
                }
            }); // edge2
        }); // edge1
    }); // nodes
}


/* Computes and stores the maximum X and Y distances from the center of mass,
   and the maximum normalized Euclidean distance of all mode nodes.
   Excludes the $START node from calculations. Results are stored on the nodeToHTMLColor function. */
function computeGraphLayoutBounds(graph) {
    // The start node is always gray and should not be included in the metrics
    const modeNodes = graph.nodes().map(function (v) { return graph.node(v); }).filter(function (node) { return node.label !== '$START'; });

    let centerX = 0, centerY = 0;
    for (const node of modeNodes) {
        centerX += node.x;
        centerY += node.y;
    }
    centerX /= modeNodes.length;
    centerY /= modeNodes.length;

    // Max X and Y distances from the center of mass, at least 1 so that they can be denominators
    let maxXDistance = 1, maxYDistance = 1;
    for (const node of modeNodes) {
        maxXDistance = Math.max(maxXDistance, Math.abs(node.x - centerX));
        maxYDistance = Math.max(maxYDistance, Math.abs(node.y - centerY));
    }

    // Max normalized Euclidean distance, at least 1 so that it can be a denominator
    let maxNormalizedDistance = 1;
    for (const node of modeNodes) {
        maxNormalizedDistance = Math.max(maxNormalizedDistance, Math.hypot((node.x - centerX) / maxXDistance, (node.y - centerY) / maxYDistance));
    }

    // Color order is the clockwise order of the nodes around the center of mass
    const angle = function (node) { return Math.atan2(node.y - centerY, node.x - centerX); };
    modeNodes.sort(function (a, b) { return angle(a) - angle(b); });
    modeNodes.forEach(function (node, index) { node.colorOrder = index; });

    // Store as properties on the nodeToHTMLColor function
    nodeToHTMLColor.centerOfMass = {x: centerX, y: centerY};
    nodeToHTMLColor.maxXDistance = maxXDistance;
    nodeToHTMLColor.maxYDistance = maxYDistance;
    nodeToHTMLColor.maxNormalizedDistance = maxNormalizedDistance;
    nodeToHTMLColor.numNodes = modeNodes.length;
}


function nodeToHTMLColor(node) {
    if (node.label === 'Play') {
        // Force the Play node to white. It is almost always near
        // the center of the graph and nearly white anyway, but
        // this improves contrast.
        return '#fff';
    }
    
    if (node.label === '$START') {
        // $START is a virtual node inserted for graph visualization
        // that connects to the game's actual starting mode
        return '#888';
    }

    // Compute hue based on node's clockwise ordering
    const hue = (270 + 360 * node.colorOrder / nodeToHTMLColor.numNodes) % 360;

    // Compute normalized distance from center of mass, using max(..., 1) inline
    const dx = (node.x - nodeToHTMLColor.centerOfMass.x) / Math.max(nodeToHTMLColor.maxXDistance, 1);
    const dy = (node.y - nodeToHTMLColor.centerOfMass.y) / Math.max(nodeToHTMLColor.maxYDistance, 1);
    const distance = Math.hypot(dx, dy) / Math.max(nodeToHTMLColor.maxNormalizedDistance, 1);

    // Compute saturation from distance
    let saturation = distance * 0.5 + 0.1;
    
    // Decrease saturation for purple-blue colors
    const purpleness = Math.pow(1 - Math.max(0, Math.min(1, Math.abs((hue - 290) / 60))), 1.5);
    saturation *= (1 - 0.55 * purpleness);
    
    // Convert HSV to RGB using QRuntime function
    const rgb = QRuntime.artist_hsv_to_rgb({
        h: hue / 360,
        s: saturation,
        v: 1
    });
    
    return `rgb(${Math.round(rgb.r * 255)}, ${Math.round(rgb.g * 255)}, ${Math.round(rgb.b * 255)})`;
}


/* The SVG group for edge `e` of the laid-out mode graph `graph`. `i` makes the IDs of its arrowheads and gradient unique. */
function modeGraphEdgeSVG(graph, e, i) {
    const edge = graph.edge(e);
    let svg = `<g class="edge" id="${sourceLocationToModeGraphEdgeId(edge.url, edge.lineNumber)}"`;
    if (edge.url) {
        svg += ` onclick="editorGotoFileLine('${edge.url}', ${edge.lineNumber})"`;
    }
    svg += '>';
    // Inherit color from the start node, or use gray for start edge
    edge.color = (! edge.url) ? '#888' : nodeToHTMLColor(graph.node(e.v));
    edge.endColor = nodeToHTMLColor(graph.node(e.w));
    const points = edge.points;
    
    // Define arrow head
    svg += `<defs>
    <marker id="arrowhead${i}" markerWidth="8" markerHeight="8" refX="7" refY="2" orient="auto" position="95%">
      <path d="M 0 0 L 0 4 L 6 2 z" fill="${edge.color}" />
    </marker>
  </defs>`;

    // Browsers have weird svg-filter issues (that affect shadow
    // rendering) with small objects in SVG, even if they have
    // correct bounding boxes.  Compute our own bounds bounds for the curve
    // to detect too-small boxes.
    const minX = Math.min(...points.map(function (p) { return p.x; })), maxX = Math.max(...points.map(function (p) { return p.x; }));
    const minY = Math.min(...points.map(function (p) { return p.y; })), maxY = Math.max(...points.map(function (p) { return p.y; }));
    const tooSmall = Math.min(maxX - minX, maxY - minY) < 8;
    
    // Define bidirectional arrow
    if (edge.bidir) {
        // Set the x1,y1 and x2,y2 based on the path direction
        const first = points[0], last = points[points.length - 1];
        const x1 = (last.x > first.x) ? minX : maxX;
        const y1 = (last.y > first.y) ? minY : maxY;
        const x2 = (last.x > first.x) ? maxX : minX;
        const y2 = (last.y > first.y) ? maxY : minY;

        // gradientUnits="userSpaceOnUse" is needed to support perfectly horizontal lines
        // with zero vertical extent
        svg += `<defs>
    <marker id="endarrowhead${i}" markerWidth="8" markerHeight="8" refX="0" refY="2" orient="auto" position="5%">
      <path d="M 0 2 L 6 0 L 6 4 z" fill="${edge.endColor}" />
    </marker>
    <linearGradient id="gradient${i}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="${edge.endColor}"/>
      <stop offset="100%" stop-color="${edge.color}"/>
    </linearGradient>
  </defs>`;
    }

    svg += `<path class="edgeLine" stroke="${edge.bidir ? 'url(#gradient' + i + ')' : edge.color}" marker-end="url(#arrowhead${i})" `;
    if (tooSmall) {
        svg += 'style="filter:none" ';
    }

    if (edge.bidir) {
        svg += `marker-start="url(#endarrowhead${i}" `;
    }

    svg += `d="M ${points[0].x} ${points[0].y} ${modeGraphEdgePath(points)}"/>`;

    if (edge.label) { svg += `<text class="edgeLabel" x="${edge.x}" y="${edge.y}" fill="${edge.color}">${escapeHTMLEntities(edge.label)}</text>`; }
    return svg + '</g>';
}


/* The SVG path commands after the initial move-to for an edge through `points` */
function modeGraphEdgePath(points) {
    const N = points.length;
    if (N === 2) {
        // Line
        return `L ${points[1].x} ${points[1].y}`;
    } else if (N === 3) {
        // Quadratic bezier
        return `Q ${points[1].x} ${points[1].y}, ${points[2].x} ${points[2].y} `;           
    } else if (N === 4) {
        // Never observed to be generated by dagre
        return `C ${points[1].x} ${points[1].y}, ${points[2].x} ${points[2].y}, ${points[3].x} ${points[3].y} `;
    } else if (N >= 5) {
        // Quadratic bezier with a line in the center. Yse a
        // polyline for that central linear part in case something
        // unexpected happened and there actually are intermediate
        // nodes off the line.
        let path = `Q ${points[1].x} ${points[1].y}, ${points[2].x} ${points[2].y} `;
        for (let i = 3; i < N - 2; ++i) {
            path += `L ${points[i].x} ${points[i].y} `;
        }
        return path + `Q ${points[N - 2].x} ${points[N - 2].y}, ${points[N - 1].x} ${points[N - 1].y} `;
    }
    return '';
}


/* The SVG group for mode graph node `node` */
function modeGraphNodeSVG(node) {
    // enlarge the nodes to account for rounded rect
    node.width += 8; node.height += 8;

    // Group elements comprising the visual node
    let svg = `<g class="node" id="${modeNameToModeGraphModeId(node.label)}">`;

    if (node.label === '$START') {
        // Simple gray circle for start node, sized to match node height
        svg += `<circle cx="${node.x}" cy="${node.y}" r="${MODE_GRAPH_NODE_HEIGHT / 2}" fill="#888"/>`;
    } else {
        svg += `<rect x="${node.x - node.width / 2}" y="${node.y - node.height / 2}" width="${node.width}" height="${node.height}" rx="16" ry="16" fill="${nodeToHTMLColor(node)}" onclick="onProjectSelect(undefined, 'mode', gameSource.modes[${gameSource.modes.findIndex(mode => mode.name === node.mode.name)}]);"/>`;

        // Ring for inner border
        svg += `<rect class="border" x="${node.x - node.width / 2 + 2}" y="${node.y - node.height / 2 + 2}" width="${node.width - 4}" height="${node.height - 4}" fill="none" rx="14" ry="14" stroke="none"/>`;
        svg += `<text class="nodeLabel" x="${node.x}" y="${node.y}" width="${node.width}" height="${node.height}">${node.label}</text>`;
    }
    return svg + '</g>';
}

/* Callback from the runtime when $gameMode is changed.

   - mode: the new mode
   - url: the line of quadplay source that triggered the change
   - line: the line of quadplay source that triggered the change
  */
function $updateIDEModeGraph(mode, url, lineNumber, reason) {
    void reason;
    // Remove highlight from all elements
    const modeGraph = document.querySelector('.modeGraph');
    if (modeGraph) {
        modeGraph.querySelectorAll('.highlight').forEach(el => el.classList.remove('highlight'));
    } else {
        if (useIDE) {console.log('Error: could not find mode graph when using the IDE'); }
        // The mode graph is not open, so do nothing
        return;
    }

    const modeId = modeNameToModeGraphModeId(mode.$name);
    const currentModeNode = document.getElementById(modeId);
    if (currentModeNode) {
        currentModeNode.classList.add('highlight');
    }

    // Highlight the edge that triggered the mode change, which is the start edge when there is no url
    const lastEdge = document.getElementById(sourceLocationToModeGraphEdgeId(url, lineNumber));
    if (lastEdge) {
        lastEdge.classList.add('highlight');
    }
}
