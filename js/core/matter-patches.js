// Speed-ups patched into Matter.js internals: circle collisions and a linear pair update.

// Matter tests every pair as polygons (a droplet is a 10-sided polygon), which is the most expensive part
// of a step once there are thousands of droplets. Two plain circles only need a distance check; the
// result is filled in exactly like Matter's own (normal from bodyB toward bodyA, polygon corners as
// contact points), so the solver can't tell the difference.
function installCircleCollisionFastPath() {
    const Collision = Matter.Collision;
    const Pair = Matter.Pair;
    const Vertices = Matter.Vertices;
    if (!Collision || typeof Collision._findSupports !== 'function' || !Pair || typeof Pair.id !== 'function') {
        return; // different Matter version: keep its own detector
    }
    const polygonCollides = Collision.collides;

    Collision.collides = function (bodyA, bodyB, pairs) {
        const rA = bodyA.circleRadius;
        const rB = bodyB.circleRadius;
        if (!rA || !rB || bodyA.parent !== bodyA || bodyB.parent !== bodyB) {
            return polygonCollides(bodyA, bodyB, pairs);
        }

        const dx = bodyB.position.x - bodyA.position.x;
        const dy = bodyB.position.y - bodyA.position.y;
        const rSum = rA + rB;
        const distSq = dx * dx + dy * dy;
        if (distSq >= rSum * rSum) return null;

        const pair = pairs && pairs.table[Pair.id(bodyA, bodyB)];
        let collision;
        if (pair) {
            collision = pair.collision;
        } else {
            collision = Collision.create(bodyA, bodyB);
            collision.collided = true;
            collision.bodyA = bodyA.id < bodyB.id ? bodyA : bodyB;
            collision.bodyB = bodyA.id < bodyB.id ? bodyB : bodyA;
            collision.parentA = collision.bodyA.parent;
            collision.parentB = collision.bodyB.parent;
        }
        const a = collision.bodyA;
        const b = collision.bodyB;

        const dist = Math.sqrt(distSq);
        const normal = collision.normal;
        if (dist > 1e-6) {
            normal.x = (a.position.x - b.position.x) / dist;
            normal.y = (a.position.y - b.position.y) / dist;
        } else {
            normal.x = 0;
            normal.y = 1;
        }
        collision.tangent.x = -normal.y;
        collision.tangent.y = normal.x;
        collision.depth = rSum - dist;
        collision.penetration.x = normal.x * collision.depth;
        collision.penetration.y = normal.y * collision.depth;

        // Contact points, picked the same way Matter does
        const supports = collision.supports;
        const supportsB = Collision._findSupports(a, b, normal, 1);
        let count = 0;
        if (Vertices.contains(a.vertices, supportsB[0])) supports[count++] = supportsB[0];
        if (Vertices.contains(a.vertices, supportsB[1])) supports[count++] = supportsB[1];
        if (count < 2) {
            const supportsA = Collision._findSupports(b, a, normal, -1);
            if (Vertices.contains(b.vertices, supportsA[0])) supports[count++] = supportsA[0];
            if (count < 2 && Vertices.contains(b.vertices, supportsA[1])) supports[count++] = supportsA[1];
        }
        if (count === 0) supports[count++] = supportsB[0];
        supports.length = count;
        return collision;
    };
}

// Matter 0.19 drops every finished contact with its own splice(), which is quadratic when water keeps
// making and breaking thousands of contacts. Same bookkeeping, in one pass.
function installLinearPairsUpdate() {
    const Pairs = Matter.Pairs;
    const Pair = Matter.Pair;
    if (!Pairs || !Pair || typeof Pair.create !== 'function' || typeof Pair.setActive !== 'function') return;

    Pairs.update = function (pairs, collisions, timestamp) {
        const list = pairs.list;
        const table = pairs.table;
        const collisionStart = pairs.collisionStart;
        const collisionEnd = pairs.collisionEnd;
        const collisionActive = pairs.collisionActive;
        collisionStart.length = 0;
        collisionEnd.length = 0;
        collisionActive.length = 0;

        for (let i = 0; i < list.length; i++) {
            list[i].confirmedActive = false;
        }

        for (let i = 0; i < collisions.length; i++) {
            const collision = collisions[i];
            let pair = collision.pair;
            if (pair) {
                if (pair.isActive) collisionActive.push(pair);
                else collisionStart.push(pair);
                Pair.update(pair, collision, timestamp);
                pair.confirmedActive = true;
            } else {
                pair = Pair.create(collision, timestamp);
                table[pair.id] = pair;
                collisionStart.push(pair);
                list.push(pair);
            }
        }

        // Deactivate pairs that stopped touching; forget them unless a sleeping body keeps them around
        let keep = 0;
        for (let i = 0; i < list.length; i++) {
            const pair = list[i];
            if (!pair.confirmedActive) {
                Pair.setActive(pair, false, timestamp);
                collisionEnd.push(pair);
                if (!pair.collision.bodyA.isSleeping && !pair.collision.bodyB.isSleeping) {
                    delete table[pair.id];
                    continue;
                }
            }
            list[keep++] = pair;
        }
        list.length = keep;
    };
}

export function initMatterPatches() {
    installCircleCollisionFastPath();
    installLinearPairsUpdate();
}
