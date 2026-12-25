"""Offline placement, no third-party dependencies. Geometry only; never reroutes a net."""


def layer_boxes(keys, sizes, edges):
    """Draw a left-to-right flow: remove DFS back edges for ranking only; six ordering sweeps.

    Real cell weights include final drawn / rotated sizes. Isolated cells passed here
    occupy rank zero; the caller shelves entirely disconnected cells as before.
    No recursion so long chains/cycles do not exceed Python's recursion limit.
    """
    keys = sorted(keys)
    if not keys:
        return {}
    succ = {u: [] for u in keys}
    for u, v in sorted(set(edges)):
        if u != v:
            succ[u].append(v)
    state = {}
    reverse_topo = []
    # Back edges are omitted solely from the temporary ranking graph.
    pred = {u: [] for u in keys}
    forward = {u: [] for u in keys}
    for root in keys:
        if root in state:
            continue
        state[root] = 1
        stack = [(root, iter(succ[root]))]
        while stack:
            u, it = stack[-1]
            v = next(it, None)
            if v is None:
                stack.pop()
                state[u] = 2
                reverse_topo.append(u)
                continue
            if state.get(v) == 1:
                continue
            forward[u].append(v)
            pred[v].append(u)
            if v not in state:
                state[v] = 1
                stack.append((v, iter(succ[v])))
    ranks = {}
    layers = []
    for u in reversed(reverse_topo):
        r = max((ranks[v] + 1 for v in pred[u]), default=0)
        ranks[u] = r
        if r == len(layers):
            layers.append([])
        layers[r].append(u)
    for layer in layers:
        layer.sort()
    pos = {v: (i + .5) / len(layer) for layer in layers for i, v in enumerate(layer)}
    for sweep in range(6):
        down = sweep % 2 == 0
        order = range(1, len(layers)) if down else range(len(layers) - 2, -1, -1)
        neighbors = pred if down else forward
        for r in order:
            layer = layers[r]
            def score(v):
                adj = neighbors[v]
                return sum(pos[w] for w in adj) / len(adj) if adj else pos[v]
            layer.sort(key=score)
            for i, v in enumerate(layer):
                pos[v] = (i + .5) / len(layer)
    # Polish adjacent rows against immediate ranks. For adjacent boxes the only
    # changed crossings are the pairs of touching edges. Keep it bounded on
    # clock/reset fanout; nonadjacent ranks already voted in the sweeps above.
    previous = {u: [v for v in pred[u] if ranks[v] == ranks[u]-1] for u in keys}
    following = {u: [v for v in forward[u] if ranks[v] == ranks[u]+1] for u in keys}
    ordinal = {u: i for layer in layers for i, u in enumerate(layer)}
    for sweep in range(6):
        changes = 0
        for layer in (layers if sweep % 2 == 0 else reversed(layers)):
            indices = range(len(layer)-1) if sweep % 2 == 0 else range(len(layer)-2, -1, -1)
            for i in indices:
                a, b = layer[i], layer[i+1]
                pairs = ((previous[a],previous[b]),(following[a],following[b]))
                if sum(len(x)*len(y) for x,y in pairs)>512:
                    continue
                # Positive iff swapping a and b strictly reduces inversions.
                gain = sum((ordinal[x]>ordinal[y]) - (ordinal[x]<ordinal[y])
                           for xs,ys in pairs for x in xs for y in ys)
                if gain > 0:
                    layer[i],layer[i+1] = b,a
                    ordinal[b],ordinal[a] = i,i+1
                    changes += 1
        if not changes:
            break
    coords = {}
    x = 230
    layer_heights = [sum(sizes[k][1] for k in layer) + 58 * (len(layer) - 1) for layer in layers]
    max_h = max(layer_heights)
    for layer, lh in zip(layers, layer_heights):
        y = 60 + (max_h - lh) // 2
        for k in layer:
            coords[k] = [x, y]
            y += sizes[k][1] + 58
        x += max(sizes[k][0] for k in layer) + 84
    return coords

class BoxRows:
    """Vertical band candidate filter, not a geometry predicate.

    Both of the original collision predicates are evaluated unmodified. Keep a
    12-unit halo (largest margin used there). Oversize boxes use one overflow
    set and long queries fall back to all keys instead of allocating huge ranges.
    """
    def __init__(self, coords, sizes):
        self.coords, self.sizes = coords, sizes
        self.bins, self.keys, self.large = {}, {}, set()
        for k, (x,y) in coords.items():
            self.update(k, y)

    def update(self, k, y):
        old = self.keys.pop(k, ())
        for q in old:
            self.bins[q].discard(k)
        self.large.discard(k)
        lo, hi = int((y-12)//160), int((y+self.sizes[k][1]+12)//160)
        if hi-lo > 64:
            self.large.add(k)
        else:
            bands = range(lo,hi+1)
            self.keys[k] = bands
            for q in bands:
                self.bins.setdefault(q,set()).add(k)

    def hits(self, y0, y1):
        lo,hi = int(y0//160),int(y1//160)
        if hi-lo > 64:
            return self.coords.items()
        found = self.large.copy()
        for q in range(lo,hi+1):
            found.update(self.bins.get(q,()))
        return ((k,self.coords[k]) for k in found)
