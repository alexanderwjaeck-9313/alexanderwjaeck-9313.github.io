{
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const $ = id => document.getElementById(id), T = window.THREE, D = Math.PI / 180;

  /* ---------- plain page parts (no 3D needed) ---------- */
  /* recovery bay labels: [text, mm from the nose tip, above?] on a picture that runs 0 to 730 mm */
  const BAY = [['Nose cone', 120, 1], ['Eyebolt', 291, 0], ['Shear pins', 315, 1], ['Shock cord', 351, 0], ['Parachute, bundled', 415, 1], ['Swivel', 480, 0], ['Line cutters', 492, 1], ['Charge wells', 570, 1], ['Charge bulkhead', 587, 0]];
  $('bay').insertAdjacentHTML('beforeend', BAY.map(([t, mm, up]) => {
    const x = (v => (109 + v / 730 * 2202) / 24)(mm);
    return `<span style="left:${x}%;${up ? 'top:18px' : 'bottom:14px'}">${t}</span><i style="left:${x}%;${up ? 'top:40px;height:44px' : 'bottom:36px;height:44px'}"></i>`;
  }).join(''));
  { const b = $('bay').parentElement; if (b.scrollWidth > b.clientWidth) b.scrollLeft = b.scrollWidth * .37; }   // phones: start on the hardware, not the empty nose

  /* ---------- 3D ---------- */
  const ALU = { color: '#e0e2e5', metal: 1, rough: .35 }, BRASS = { color: '#f2b84b', metal: 1, rough: .34 }, STEEL = { color: '#8b8e93', metal: 1, rough: .28, edgeA: .3 }, DARK = { color: '#26272a', metal: .5, rough: .5 };
  const brakeFinish = n => /Primary|Secondary/.test(n) ? BRASS : /gearhead \(/.test(n) ? DARK : /Worm|Pin|Screw|bearing|Key/.test(n) ? STEEL : ALU;
  const ease = x => 1 - (1 - x) ** 3;
  const fail = (id, e) => { console.warn(id, e); $(id).classList.add('nogl'); };

  async function hero() {
    const info = await CAD.load('rk'), tall = () => innerWidth <= 860;
    const spin = new T.Group(), up = new T.Group(), tilt = new T.Group(), root = new T.Group(); let m;
    const s = await CAD.stage($('rocket'), {
      fov: 38, view: [0, 0, 0], floor: css('--glow'), sky: css('--deep'), bounce: 2.2, key: 12, sun: 1.4,
      dist: (w, h) => tall() ? 1500 * Math.max(1, 1.2 / (w / h)) : Math.max(1330, 1330 * 1.75 / (w / h)),
      offset: () => tall() ? [.02, .02] : [.035, .02],
      setup() {
        m = CAD.build(info, n => ({ ...brakeFinish(n), edgeA: .45 })); m.root.position.z = 760;
        spin.add(m.root); up.add(spin); up.rotation.x = -Math.PI / 2; tilt.add(up); root.add(tilt); return { root, parts: m.parts };
      }
    });
    const pose = () => { tilt.rotation.x = (tall() ? 44 : 47) * D; root.rotation.z = (tall() ? -47 : -60) * D; spin.rotation.z = 25 * D; };
    pose(); addEventListener('resize', () => { pose(); s.draw(); });
    if (CAD.calm) { CAD.wings(m.parts, 65); s.draw(); return s; }
    let t0 = 0, tx = 0, ty = 0;
    s.onframe = now => {
      t0 ||= now; const k = Math.min(1, Math.max(0, (now - t0 - 350) / 1700));
      CAD.wings(m.parts, 65 * ease(k)); m.root.position.z = 760 + scrollY * .55;
      s.v.dx += (tx - s.v.dx) * .08; s.v.dy += (ty - s.v.dy) * .08;
      return k < 1 || Math.abs(tx - s.v.dx) + Math.abs(ty - s.v.dy) > .02;
    };
    $('top').addEventListener('pointermove', e => { if (e.pointerType !== 'mouse') return; tx = (e.clientX / innerWidth - .5) * 9; ty = (e.clientY / innerHeight - .5) * 6; s.draw(); });
    addEventListener('scroll', () => { if (scrollY < innerHeight * 1.2) s.draw(); }, { passive: true });
    s.draw(); return s;
  }

  async function brake() {
    const info = await CAD.load('ab'); let m, glass = true;
    const tags = [];
    const s = await CAD.stage($('brake'), {
      fov: 26, view: [14, 13, 0], floor: '#50555c', key: 9, sun: 1.3, fill: 1.1, turn: 'Air brake model. Use the arrow keys to rotate it.',
      dist: (w, h) => 500 * Math.max(1, .98 / (w / h)),
      after: api => { api.el.classList.toggle('turned', Math.abs(api.v.yaw - 14) > 28 || Math.abs(api.v.pitch - 13) > 22); CAD.leaders(api, $('brake').querySelector('.lead'), tags); },
      setup() {
        m = CAD.build(info, n => n === 'Casing' ? { color: '#dfe6ee', metal: .2, rough: .2, glass: .08, edge: '#ffffff', edgeA: .32 } : brakeFinish(n));
        const box = new T.Mesh(new T.BoxGeometry(41.9, 41.9, 57), new T.MeshStandardMaterial({ color: '#26272a', metalness: .5, roughness: .5 }));
        box.position.set(-4.764, 6.374, -50.5); m.root.add(box);          // stand-in for the purchased motor
        const r = new T.Group(); m.root.position.set(4.764, -6.374, -38); r.add(m.root); r.rotation.x = -Math.PI / 2; return { root: r, parts: m.parts };
      }
    });
    const pick = (name, i = 0) => m.parts.filter(p => p.name.startsWith(name))[i];
    tags.push({ el: $('t-wing'), part: pick('Wing Flap', 1), at: [35, 0, -34] }, { el: $('t-worm'), part: pick('Worm gear', 2), at: [0, 0, 33] },
      { el: $('t-prim'), part: pick('Primary gear'), at: [0, 0, 6] }, { el: $('t-head'), part: pick('GP42'), at: [0, 0, 40] });

    const shell = m.parts.filter(p => p.name === 'Casing')[0], range = $('angle');
    const set = () => {
      const a = +range.value; CAD.wings(m.parts, a); $('o-angle').textContent = `${a % 1 ? a.toFixed(1) : a}°`;
      $('o-turns').textContent = a ? `At ${a % 1 ? a.toFixed(1) : a}°, each worm has turned ${(a / 11.25).toFixed(1)} times and the motor ${Math.round(a * 432.6 / 360)} times.` : 'At 0°, the wings sit flush with the body.';
      s.draw();
    };
    range.addEventListener('input', set); set();
    $('shell').onclick = e => {
      glass = !glass; const f = shell.mat.face;
      f.transparent = glass; f.opacity = glass ? .08 : 1; f.depthWrite = !glass; f.metalness = glass ? .2 : 1; f.roughness = glass ? .2 : .35; f.needsUpdate = true;
      shell.mat.line.color.set(glass ? '#ffffff' : '#0b0b0b');
      e.currentTarget.setAttribute('aria-pressed', !glass); s.draw();
    };
    return s;
  }

  window.__ready = false;
  const run = (f, id) => f().catch(e => fail(id, e));
  window.__stages = Promise.all([run(hero, 'rocket'), run(brake, 'brake')]).then(a => { setTimeout(() => window.__ready = true, 200); return a; });
}
