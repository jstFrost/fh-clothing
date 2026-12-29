"use strict";
// Room for the camera. It stands in front of the character, a little to one side to leave space for the panels, and people open a wardrobe facing
// it, or a wall: then the character turns to where there is space, and in a small room the camera comes closer with a wider lens, so the same
// part of the body is seen. Once placed, where it really stands is looked at again: whatever is still between it and the body brings it closer.
module.exports = function createRoom({ attempt }) {
  const WANT = 405, REACH = 560, GAP = 25, BODY = 45, SIDE = 25, SHIFT = 40, LEAST = 60, WIDEST = 90, CHECK_MS = 60, CHECKS = 3;   // cm, degrees for the lens
  const HEIGHTS = [65, 0], TURNS = [0, 30, -30, 60, -60, 90, -90, 120, -120, 150, -150, 180];
  const rad = (deg) => (deg * Math.PI) / 180, deg = (r) => (r * 180) / Math.PI;
  const apart = (a, b) => Math.abs(((a - b) % 360 + 540) % 360 - 180);
  let free = Infinity, side = 0, dir = 0, follows = false, placed = null, checking = null, left = 0;
  // How much of the line from the body to that point is free, 0 to 1. "camera" is what the game's own camera minds and goes through players;
  // some shop furniture and walls only stop "visibility", which also sees the player's own body (a bone is told): that is no obstacle.
  function clear(at, to) {
    const long = Math.hypot(to.x - at.x, to.y - at.y, to.z - at.z), from = (d) => ({ x: at.x + ((to.x - at.x) * d) / long, y: at.y + ((to.y - at.y) * d) / long, z: at.z + ((to.z - at.z) * d) / long });
    if (long < BODY) return 1;
    const look = (start, channel) => { const hit = World.lineTrace(from(start), to, { channel }); return !hit || hit.bone ? long : hit.startPenetrating ? -1 : start + hit.distance; };
    let far = look(0, "camera");
    if (far < 0) far = look(BODY, "camera");   // standing inside something says nothing about what is in front
    const seen = look(BODY, "visibility");
    return Math.min(far < 0 ? long : far, seen < 0 ? long : seen) / long;
  }
  // How far the camera may stand that way, when it is moved up to `aside` to either side.
  function ahead(at, yaw, aside) {
    const x = Math.cos(rad(yaw)), y = Math.sin(rad(yaw)), sides = [-aside - SIDE, -SIDE, 0, SIDE, aside + SIDE];
    let far = REACH;
    for (let again = 0; again < 4; again++) {   // closer, the same step to the side is a wider angle: other things are in the way
      let least = 1;
      for (const up of HEIGHTS) for (const s of sides) least = Math.min(least, clear({ ...at, z: at.z + up }, { x: at.x + x * far - y * s, y: at.y + y * far + x * s, z: at.z + up }));
      if (least >= 0.999) break;
      far *= least;
      if (far < LEAST) break;
    }
    return far - GAP;
  }
  // How far to the side it may be moved: a wall right beside the body leaves less.
  function beside(at, yaw, aside) {
    if (!aside) return 0;
    const x = Math.cos(rad(yaw)), y = Math.sin(rad(yaw)), long = Math.max(BODY + 5, aside + GAP);
    const least = Math.min(...HEIGHTS.flatMap((up) => [long, -long].map((s) => clear({ ...at, z: at.z + up }, { x: at.x - y * s, y: at.y + x * s, z: at.z + up })))) * long;
    return least >= long ? aside : Math.max(0, Math.min(aside, least - GAP));
  }
  // Once for each opening, before the first picture.
  function choose() {
    leave(); free = Infinity; side = SHIFT; follows = false;
    attempt("room", () => {
      const at = LocalPlayer.getPosition(), facing = LocalPlayer.getRotation();
      if (!at || !facing) return;
      dir = facing.yaw;
      let best = null;
      for (const turn of TURNS) {
        const room = ahead(at, facing.yaw + turn, beside(at, facing.yaw + turn, side));
        if (!best || room > best.room) best = { turn, room };
        if (room >= WANT) break;
      }
      if (best.turn && LocalPlayer.setRotation(facing.yaw + best.turn) === true) dir = facing.yaw + best.turn;
      else if (best.turn) best.room = ahead(at, facing.yaw, beside(at, facing.yaw, side));
      free = Math.max(LEAST, best.room);
    });
  }
  function fit(frame) {
    attempt("room", () => {
      const at = LocalPlayer.getPosition(), facing = LocalPlayer.getRotation();
      if (at && facing) { 
        const way = follows ? facing.yaw : dir, shift = Number(frame.shift) || 0;
        side = beside(at, way, Math.abs(shift));
        frame = { ...frame, shift: Math.sign(shift) * side };
        // what was found out about this way by looking (see check) still holds
        const known = placed && placed.way === way ? placed.known : Infinity;
        free = Math.max(LEAST, Math.min(known, ahead(at, way, side)));
        placed = { frame, way, known };
      }
    });
    later(CHECKS);
    return within(frame);
  }
  function within(frame) {
    const { dist, pitch, fov } = frame;
    if (!(dist > free)) return frame;
    const by = dist / free;
    return { ...frame, dist: free, pitch: deg(Math.atan(Math.tan(rad(pitch)) * by)), fov: Math.min(WIDEST, deg(2 * Math.atan(Math.tan(rad(fov / 2)) * by))) };
  }
  // Where the camera really is, a moment after it was placed.
  function later(times) { if (checking !== null) clearTimeout(checking); left = times; checking = setTimeout(check, CHECK_MS); }
  function check() {
    checking = null;
    attempt("room", () => {
      const at = LocalPlayer.getPosition(), facing = LocalPlayer.getRotation(), view = Camera.capture(), eye = view && view.position;
      if (!placed || !at || !facing || !eye) return;
      const far = Math.hypot(eye.x - at.x, eye.y - at.y), way = deg(Math.atan2(eye.y - at.y, eye.x - at.x));
      if (far > placed.frame.dist * 2 + 100) return;   // not our camera yet
      // Turned by the player, the character may take the camera along the next time it is placed, or not.
      if (apart(facing.yaw, dir) > 40) follows = apart(way, facing.yaw) < apart(way, dir);
      const open = clear({ ...at, z: at.z + 40 }, eye);
      if (open >= 0.999) return;
      free = placed.known = Math.max(LEAST, Math.min(free, far) * open - GAP);
      placed.way = follows ? facing.yaw : dir;
      console.info(`[fh-clothing] something in front of the camera: ${Math.round(far)} cm becomes ${Math.round(free)}`);
      CreatorPreview.setCamera(within(placed.frame));
      if (left > 1) later(left - 1);
    });
  }
  function leave() { if (checking !== null) clearTimeout(checking); checking = null; placed = null; }
  return { choose, fit, leave };
};
