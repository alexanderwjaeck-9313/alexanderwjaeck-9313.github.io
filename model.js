/* Loads the CAD meshes in models/ and shows them in a <div class="stage">.
   Each model is <name>.json: part list, placement, and base64 geometry, exported from SOLIDWORKS via STEP. */
const CAD = (() => {
  const T = window.THREE, rad = Math.PI / 180;
  if (T) T.ColorManagement.legacyMode = false;   // read hex colours as sRGB
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cache = {};

  function load(name) {
    return cache[name] ??= (async () => {
      const info = await fetch(`models/${name}.json`).then(r => r.json());
      const bin = Uint8Array.from(atob(info.geometry), c => c.charCodeAt(0)).buffer; info.geometry = null;
      for (const d of info.defs) {
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.InterleavedBufferAttribute(new T.InterleavedBuffer(new Int16Array(bin, d.p, d.nv * 4), 4), 3, 0));
        g.setAttribute('normal', new T.InterleavedBufferAttribute(new T.InterleavedBuffer(new Int8Array(bin, d.n, d.nv * 4), 4), 3, 0, true));
        g.setIndex(new T.BufferAttribute(new Uint32Array(bin, d.i, d.ni), 1));
        g.boundingSphere = new T.Sphere(new T.Vector3(), 60000);
        d.geo = g;
        if (d.ne) {
          d.edge = new T.BufferGeometry();
          d.edge.setAttribute('position', new T.BufferAttribute(new Int16Array(bin, d.e, d.ne * 3), 3));
          d.edge.boundingSphere = g.boundingSphere;
        }
      }
      return info;
    })();
  }

  /* finish = (part name, path) -> {color, metal, rough, glass, hide, edge} */
  function build(info, finish) {
    const root = new T.Group(), parts = [], mats = {};
    for (const it of info.inst) {
      const d = info.defs[it.d], f = finish(d.name, it.path);
      if (!f || f.hide) continue;
      const k = JSON.stringify(f);
      const m = mats[k] ??= {
        face: new T.MeshStandardMaterial({ color: f.color, metalness: f.metal ?? .9, roughness: f.rough ?? .38,
          transparent: !!f.glass, opacity: f.glass || 1, depthWrite: !f.glass, side: f.glass ? T.DoubleSide : T.FrontSide,
          polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }),
        line: new T.LineBasicMaterial({ color: f.edge ?? 0x0b0b0b, transparent: true, opacity: f.edgeA ?? .5 }) };
      const place = new T.Group(), move = new T.Group(), fit = new T.Group();
      const a = it.m;
      place.matrixAutoUpdate = false;
      place.matrix.set(...a[0], ...a[1], ...a[2], 0, 0, 0, 1);
      fit.position.set(...d.c); fit.scale.setScalar(d.s);
      const mesh = new T.Mesh(d.geo, m.face); mesh.renderOrder = f.glass ? 2 : 0; fit.add(mesh);
      if (d.edge) { const l = new T.LineSegments(d.edge, m.line); l.renderOrder = f.glass ? 3 : 1; fit.add(l); }
      move.add(fit); place.add(move); root.add(place);
      parts.push({ name: d.name, path: it.path, place, move, def: d, mat: m });
    }
    return { root, parts };
  }

  /* Air brake drive. Ratios from the CAD: 32-tooth sector on a single-start worm, 14T gears on the worms, 16T gear on the motor side. */
  const HINGE = [25.614, 31];                 // mm from the bay axis, mm above the bracket base
  function wings(parts, deg) {
    const t = -deg * rad, worm = deg * 32 * rad, c = Math.cos(t), s = Math.sin(t);
    for (const p of parts) {
      if (p.name === 'Wing Flap') {
        p.move.rotation.y = t;
        p.move.position.set(HINGE[0] - (c * HINGE[0] + s * HINGE[1]), 0, HINGE[1] - (-s * HINGE[0] + c * HINGE[1]));
      } else if (p.name === 'Worm gear' || p.name === 'Secondary gear') p.move.rotation.z = worm;
      else if (p.name === 'Primary gear') p.move.rotation.z = -worm * 14 / 16;
    }
  }

  /* Soft-box studio used for reflections. floor = bounce colour */
  function studio(renderer, { floor = '#777777', key = 9, sky, fill = 0, bounce = 1.5 }) {
    const s = new T.Scene(), box = new T.BoxGeometry();
    const add = (c, i, x, y, z, w, h, d) => {
      const m = new T.Mesh(box, new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(i) }));
      m.position.set(x, y, z); m.scale.set(w, h, d); s.add(m);
    };
    s.add(new T.Mesh(new T.SphereGeometry(20, 24, 16), new T.MeshBasicMaterial({ color: sky ? new T.Color(sky) : new T.Color(floor).multiplyScalar(.55), side: T.BackSide })));
    add('#ffffff', key, 0, 9, 1, 11, .3, 4); add('#ffffff', key * .55, -10, 3, 5, .3, 7, 5);
    add('#ffffff', key * .35, 10, 1, -4, .3, 9, 3); add(floor, bounce, 0, -9, 0, sky ? 7 : 16, .3, 16);
    if (fill) add('#ffffff', fill, 1, 1, 12, 9, 6, .3); else add('#0a0a0a', 1, 4, 2, 11, 7, 6, .3);
    const g = new T.PMREMGenerator(renderer), e = g.fromScene(s, .03).texture; g.dispose(); return e;
  }

  /* One canvas. opt: {fov, view:[yaw,pitch,roll], dist(w,h), target, floor, setup(scene)->{root,parts}, spin, labels} */
  async function stage(el, opt) {
    const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: !!opt.keep });
    renderer.outputEncoding = T.sRGBEncoding; renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = opt.exposure ?? 1;
    const scene = new T.Scene(), cam = new T.PerspectiveCamera(opt.fov ?? 28, 1, 1, 9000);
    scene.environment = studio(renderer, opt);
    const sun = new T.DirectionalLight('#ffffff', opt.sun ?? 1.1); sun.position.set(-3, 6, 5); scene.add(sun);
    const orbit = new T.Group(), model = await opt.setup(); orbit.add(model.root); scene.add(orbit);
    const cv = renderer.domElement; el.append(cv);
    const v = { yaw: opt.view[0], pitch: opt.view[1], roll: opt.view[2] ?? 0, dx: 0, dy: 0 };
    let W = 0, H = 0, seen = true, dirty = true, raf = 0;
    const api = { el, cv, scene, cam, orbit, model, v, renderer, size: () => [W, H], draw() { dirty = true; tick(); }, onframe: null };

    function frame() {
      orbit.rotation.set(0, 0, 0);
      orbit.quaternion.setFromEuler(new T.Euler((v.pitch + v.dy) * rad, (v.yaw + v.dx) * rad, v.roll * rad, 'ZXY'));
      const d = opt.dist(W, H), o = opt.offset ? opt.offset(W, H) : [0, 0];
      cam.position.set(0, 0, d); cam.lookAt(0, 0, 0);
      cam.setViewOffset(W, H, -o[0] * W, -o[1] * H, W, H);
      cam.updateMatrixWorld(); orbit.updateMatrixWorld(true);
      renderer.render(scene, cam); opt.after?.(api);
    }
    function tick() {
      if (raf) return;
      raf = requestAnimationFrame(now => {
        raf = 0; if (!seen || !W) return;
        const more = api.onframe?.(now);
        if (dirty || more) { dirty = false; frame(); }
        if (more) tick();
      });
    }
    new ResizeObserver(() => {
      W = el.clientWidth; H = el.clientHeight; if (!W || !H) return;
      renderer.setPixelRatio(Math.min(Math.max(devicePixelRatio || 1, 1.5), 2)); renderer.setSize(W, H, false);
      cam.aspect = W / H; cam.updateProjectionMatrix(); api.draw();
    }).observe(el);
    new IntersectionObserver(e => { seen = e.at(-1).isIntersecting; if (seen) api.draw(); }, { rootMargin: '80px' }).observe(el);

    if (opt.turn) {                            // drag, touch or arrow keys to turn the part
      cv.tabIndex = 0; cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', opt.turn); cv.style.touchAction = 'pan-y'; cv.style.cursor = 'grab';
      let p = null, vx = 0;
      const lim = () => v.pitch = Math.max(-80, Math.min(80, v.pitch));
      cv.addEventListener('pointerdown', e => { p = [e.clientX, e.clientY]; vx = 0; cv.setPointerCapture(e.pointerId); cv.style.cursor = 'grabbing'; el.classList.add('used'); });
      cv.addEventListener('pointermove', e => {
        if (!p) return; vx = (e.clientX - p[0]) * .4; v.yaw += vx; if (e.pointerType === 'mouse') v.pitch += (e.clientY - p[1]) * .3;
        lim(); p = [e.clientX, e.clientY]; api.draw();
      });
      const up = () => {
        if (!p) return; p = null; cv.style.cursor = 'grab'; if (calm) return;
        const prev = api.onframe; api.onframe = n => { const a = prev?.(n); if (p || Math.abs(vx) < .05) { api.onframe = prev; return a; } v.yaw += vx; vx *= .86; return true; }; vx = Math.max(-5, Math.min(5, vx)); api.draw();
      };
      cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
      cv.addEventListener('keydown', e => {
        const k = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -6], ArrowDown: [0, 6] }[e.key];
        if (k) { e.preventDefault(); v.yaw += k[0]; v.pitch += k[1]; lim(); api.draw(); }
      });
    }
    el.classList.add('live'); api.draw(); return api;
  }

  /* label lines from fixed text slots to points on the model */
  function leaders(api, svg, list) {
    const w = new T.Vector3(), [W, H] = api.size();
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = list.map(({ el, part, at }) => {
      if (!el.offsetParent) return '';
      w.set(...at).applyMatrix4(part.move.matrix.compose(part.move.position, part.move.quaternion, part.move.scale)).applyMatrix4(part.place.matrixWorld).project(api.cam);
      const x = (w.x + 1) / 2 * W, y = (1 - w.y) / 2 * H, r = el.offsetLeft < W / 2 ? el.offsetLeft + el.offsetWidth + 8 : el.offsetLeft - 8, t = el.offsetTop + el.offsetHeight / 2;
      const d = `M${r} ${t}L${x.toFixed(1)} ${y.toFixed(1)}`;
      return `<path class="under" d="${d}"/><path d="${d}"/><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3"/>`;
    }).join('');
  }
  return { load, build, wings, stage, leaders, calm, T };
})();
