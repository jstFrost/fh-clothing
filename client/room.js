"use strict";
// Room for the camera. It stands in front of the character, and people open a wardrobe facing it, or a wall: then the character turns to
// where there is space, and in a small room the camera comes closer with a wider lens, so the same part of the body is seen.
module.exports = function createRoom({ attempt }) {
  const WANT = 405, REACH = 560, GAP = 25, BODY = 45, SIDE = 25, LEAST = 110, WIDEST = 90;   // cm, and degrees for the lens
  const HEIGHTS = [65, 0], TURNS = [0, 30, -30, 60, -60, 90, -90, 120, -120, 150, -150, 180];
  const rad = (deg) => (deg * Math.PI) / 180, deg = (r) => (r * 180) / Math.PI;
  let free = Infinity;
  // How far the camera may stand that way: the nearest thing in front, at the height of the chest and of the lens, a little to each side too.
  function ahead(at, yaw) {
    const x = Math.cos(rad(yaw)), y = Math.sin(rad(yaw));
    let far = REACH;
    for (const up of HEIGHTS) for (const side of [-SIDE, 0, SIDE]) {
      const point = (d) => ({ x: at.x + x * d - y * side, y: at.y + y * d + x * side, z: at.z + up });
      const hit = World.lineTrace(point(BODY), point(REACH), { channel: "camera" });
      if (hit) far = Math.min(far, hit.startPenetrating ? 0 : BODY + hit.distance);
    }
    return far - GAP;
  }
  // Once for each opening, before the first picture.
  function choose() {
    free = Infinity;
    attempt("room", () => {
      const at = LocalPlayer.getPosition(), facing = LocalPlayer.getRotation();
      if (!at || !facing) return;
      let best = null;
      for (const turn of TURNS) {
        const room = ahead(at, facing.yaw + turn);
        if (!best || room > best.room) best = { turn, room };
        if (room >= WANT) break;
      }
      // Nothing free on any side: what is hit is no wall, so everything stays as it was.
      if (best.room < LEAST) return;
      if (best.turn && LocalPlayer.setRotation(facing.yaw + best.turn) !== true) { const room = ahead(at, facing.yaw); if (room >= LEAST) free = room; return; }
      free = best.room;
    });
  }
  function fit(frame) {
    const { dist, pitch, fov } = frame;
    if (!(dist > free)) return frame;
    const by = dist / free;
    return { ...frame, dist: free, pitch: deg(Math.atan(Math.tan(rad(pitch)) * by)), fov: Math.min(WIDEST, deg(2 * Math.atan(Math.tan(rad(fov / 2)) * by))) };
  }
  return { choose, fit };
};
