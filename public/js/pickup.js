// ============================================================
// SATYAM GOLD - Pickup Engine (Mahindra-style pickup + bike)
// Shopkeepers  -> pickup truck, area/route-wise live load, direct confirm order
// Normal users -> bike delivery, normal checkout
// Shared by website (index) and admin panel (planner)
// ============================================================
(function () {
  'use strict';

  const OPEN = ['Pending', 'Accepted', 'Packed'];       // not yet dispatched = still "on the pickup"
  const PALETTE = ['#2563eb', '#db2777', '#0d9488', '#ea580c', '#4f46e5', '#65a30d'];
  const KINDS = [
    [/atta|aata|आटा/i, 'atta', 'A', 'Atta', '#d97706'],
    [/sattu|satu|सत्तू/i, 'sattu', 'S', 'Sattu', '#16a34a'],
    [/besan|basen|बेसन/i, 'besan', 'B', 'Besan', '#ca8a04'],
    [/chokar|chokhar|choker|bran|चोकर/i, 'chokar', 'C', 'Chokar', '#7c3aed']
  ];
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m]);
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const DEFAULT_CAP = 50;   // used when an area has no route (area-wise own pickup)

  // ---------- product -> sack kind ----------
  function kindOf(name, id) {
    const n = String(name || '');
    for (const [re, key, label, nm, color] of KINDS) if (re.test(n)) return { key, label, name: nm, color };
    const idx = Math.abs(Number(id) || n.length) % PALETTE.length;
    return { key: 'p' + (id || n), label: (n.trim()[0] || '?').toUpperCase(), name: n.trim() || 'Maal', color: PALETTE[idx] };
  }
  function unitsOf(it) { return Math.max(0, Math.ceil((Number(it.qty) || 0) * (Number(it.load_units) || 1))); }
  function bagsFromItems(items, meta) {
    const out = [];
    (items || []).forEach(it => {
      const k = kindOf(it.name, it.id);
      for (let i = unitsOf(it); i > 0; i--) out.push(Object.assign({ k }, meta));
    });
    return out;
  }
  function cartBags(cart) { return bagsFromItems(cart || SG.getCart(), { mine: true }); }
  function cartBagCount(cart) { return (cart || SG.getCart()).reduce((s, i) => s + unitsOf(i), 0); }

  // ---------- trucks ----------
  function buildTrucks(existing, mine, cap) {
    cap = Math.max(1, Number(cap) || 50);
    const all = (existing || []).concat((mine || []).map(b => Object.assign({}, b, { mine: true })));
    const trucks = [];
    for (let i = 0; i < all.length; i += cap) trucks.push({ no: trucks.length + 1, bags: all.slice(i, i + cap) });
    if (!trucks.length) trucks.push({ no: 1, bags: [] });
    return trucks;
  }
  // which trucks to show to a shopkeeper: from the truck where his load starts
  function pickDisplay(trucks, cap, hasMine) {
    let start = hasMine ? trucks.findIndex(t => t.bags.some(b => b.mine)) : trucks.length - 1;
    if (start < 0) start = 0;
    let shown = trucks.slice(start);
    if (!hasMine && shown[0].bags.length >= cap) shown = shown.concat([{ no: shown[0].no + 1, bags: [] }]); // next empty pickup
    const prevFull = start;                    // number of earlier, completely full pickups
    return { shown, prevFull };
  }

  // ---------- SVGs ----------
  const CAB_SVG = `<svg viewBox="0 0 100 62" aria-hidden="true">
    <path d="M0 4h42l17 24h30q9 0 9 9v23H0z" fill="#fff" stroke="#94a3b8" stroke-width="1.6"/>
    <path d="M8 10h31l13 18H8z" fill="#7dd3fc" stroke="#475569" stroke-width="1"/>
    <path d="M30 10v18" stroke="#64748b" stroke-width="1"/>
    <rect x="0" y="40" width="98" height="4" fill="#ef4444"/>
    <text x="9" y="55" font-size="9" font-weight="800" fill="#dc2626" font-family="Arial,sans-serif" letter-spacing="1">SATYAM</text>
    <rect x="62" y="31" width="16" height="3" rx="1.5" fill="#94a3b8"/>
    <circle cx="93" cy="35" r="3.6" fill="#fde047" stroke="#a16207"/>
    <rect x="86" y="52" width="14" height="7" rx="2" fill="#1f2937"/>
  </svg>`;
  const MINI_SVG = `<svg viewBox="0 0 64 30" aria-hidden="true">
    <rect x="1" y="6" width="35" height="14" rx="2" fill="#f97316"/>
    <rect x="4" y="2" width="6" height="6" rx="2" fill="#f6e8c8"/><rect x="12" y="3" width="6" height="5" rx="2" fill="#dcc38e"/><rect x="20" y="2" width="6" height="6" rx="2" fill="#f6e8c8"/>
    <path d="M37 6h9l7 8h9q2 0 2 3v3H37z" fill="#fff" stroke="#94a3b8" stroke-width="1"/>
    <path d="M40 8h5l4 6h-9z" fill="#7dd3fc"/>
    <circle cx="14" cy="23" r="5" fill="#0f172a"/><circle cx="14" cy="23" r="1.8" fill="#cbd5e1"/>
    <circle cx="52" cy="23" r="5" fill="#0f172a"/><circle cx="52" cy="23" r="1.8" fill="#cbd5e1"/>
  </svg>`;
  function bikeSVG(n, prev) {
    const cols = ['#fb923c', '#facc15', '#d6a76a', '#f97316', '#fbbf24', '#c58b4e'];
    let pk = '';
    const shown = Math.min(n, 9);
    for (let i = 0; i < shown; i++) {
      const x = 22 + (i % 3) * 23, y = 30 - 17 - Math.floor(i / 3) * 17;
      pk += `<g class="bk-pkg ${i < prev ? 'still' : ''}" style="--d:${(i - prev) * 0.08}s"><rect x="${x}" y="${y}" width="21" height="16" rx="2.5" fill="${cols[i % 6]}" stroke="#9a3412" stroke-width="1"/><path d="M${x + 10.5} ${y}v16" stroke="#9a3412" stroke-width="1.4" opacity=".6"/></g>`;
    }
    const wheel = (cx) => `<g class="bk-wheel"><circle cx="${cx}" cy="112" r="27" fill="#fff" stroke="#0f172a" stroke-width="7"/>
      <path d="M${cx - 24} 112h48M${cx} 88v48M${cx - 17} 95l34 34M${cx + 17} 95l-34 34" stroke="#64748b" stroke-width="2"/><circle cx="${cx}" cy="112" r="5" fill="#0f172a"/></g>`;
    return `<svg viewBox="0 0 300 150" aria-hidden="true">
      <g class="bk-box"><rect x="16" y="30" width="78" height="56" rx="7" fill="#fb923c" stroke="#c2410c" stroke-width="2.5"/>
        <rect x="16" y="30" width="78" height="12" rx="5" fill="#ea580c"/>
        <text x="55" y="70" text-anchor="middle" font-size="19" font-weight="800" fill="#fff" font-family="Arial,sans-serif">SG</text></g>
      ${pk}
      ${wheel(66)}${wheel(228)}
      <path d="M72 104q8-34 50-32l48 3q32 2 38 28l-14 8-96 2z" fill="#f97316" stroke="#9a3412" stroke-width="2"/>
      <rect x="98" y="62" width="58" height="11" rx="5" fill="#1f2937"/>
      <path d="M196 70l30 42" stroke="#475569" stroke-width="7" stroke-linecap="round"/>
      <path d="M190 56l20 4" stroke="#1f2937" stroke-width="6" stroke-linecap="round"/>
      <circle cx="216" cy="74" r="7" fill="#fde047" stroke="#a16207" stroke-width="2"/>
      <g class="bk-rider-body">
        <path d="M138 66l-4-34q-2-8 7-9t12 8l8 38z" fill="#2563eb"/>
        <path d="M152 44l38 16" stroke="#2563eb" stroke-width="8" stroke-linecap="round"/>
        <path d="M138 70l26 12 6 28" stroke="#1e3a8a" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
        <circle cx="145" cy="14" r="12" fill="#fcd9a5"/><path d="M132 14a13 13 0 0126 0v3h-26z" fill="#dc2626"/><rect x="146" y="12" width="12" height="5" rx="2" fill="#7dd3fc"/>
      </g></svg>`;
  }

  // ---------- scene renderer ----------
  function geom(cap) {
    const cols = Math.max(1, Math.min(cap, Math.max(6, Math.min(20, Math.round(Math.sqrt(cap * 2.2))))));
    return { cols, rows: Math.ceil(cap / cols) };
  }
  function truckHTML(t, cap, st, o) {
    const { cols, rows } = geom(cap);
    const n = t.bags.length, full = n >= cap;
    const pct = Math.min(100, Math.round(n / cap * 100));
    const isNew = !st.nos.includes(t.no);
    const mineBefore = st.mineBefore[t.no] || 0;
    let mi = 0, cells = '';
    // mine ordinal offset of this truck (to stagger drop animations)
    const mineIdxStart = o.mineIdx[t.no] || 0;
    const first = !st.rendered;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const i = (rows - 1 - r) * cols + c;
      if (i >= cap) { cells += '<span class="pk-slot off"></span>'; continue; }
      const b = t.bags[i];
      if (!b) { cells += '<span class="pk-slot"></span>'; continue; }
      const sameArea = !b.mine && o.myArea && Number(b.area_id) === Number(o.myArea);
      let cls = 'pk-sack ' + (b.mine ? 'mine' : 'old') + (sameArea ? ' area' : ''), d = '';
      if (b.mine) {
        const ord = mineIdxStart + (t.bags.slice(0, i).filter(x => x.mine).length);
        if (ord >= st.mine) { cls += ' drop'; d = `--d:${Math.min(1.4, (ord - st.mine) * 0.05).toFixed(2)}s;`; }
      } else if (first || isNew) { cls += ' pop'; d = `--d:${Math.min(.7, i * 0.012).toFixed(2)}s;`; }
      const tip = b.mine ? `Aapka ${b.k.name}` : (o.admin ? `${b.k.name}${b.shop_name ? ' - ' + b.shop_name : ''}${b.area_name ? ' (' + b.area_name + ')' : ''}` : `${b.k.name} (${sameArea ? 'aapke area ka' : 'dusre dukaandaar ka'})`);
      cells += `<b class="${cls}" style="--c:${b.k.color};${d}" title="${esc(tip)}"><i>${esc(b.k.label)}</i></b>`;
    }
    const tag = full ? '<span class="pk-tag">FULL ✔</span>'
      : (!n ? '<span class="pk-tag new">NAYA PICKUP</span>' : (t.no > 1 && !t.bags.some(b => !b.mine) ? '<span class="pk-tag new">NAYA PICKUP</span>' : ''));
    const prevW = st.pct[t.no] != null ? st.pct[t.no] : 0;
    return `<div class="pk-truck ${isNew ? 'enter driving' : ''}" data-no="${t.no}">
      <div class="pk-head"><span class="pk-no">Pickup #${t.no}</span>
        <span class="pk-cnt"><b>${n}</b> / ${cap} bori</span>${tag}</div>
      <div class="pk-bar"><span data-w="${pct}" style="width:${prevW}%"></span></div>
      <div class="pk-body">
        <div class="pk-bed"><div class="pk-grid" style="grid-template-columns:repeat(${cols},1fr);--cols:${cols}">${cells}</div></div>
        <div class="pk-cab">${CAB_SVG}<i class="pk-smoke"></i></div>
        <i class="pk-wheel w1"></i><i class="pk-wheel w2"></i>
      </div>
      <div class="pk-road"></div>
      ${full ? '<div class="pk-stamp">FULL</div>' : ''}
    </div>`;
  }
  // opt === true / {admin:true}  -> admin (area names)   |  {myArea:id} -> shopkeeper (no other area names)
  function legendHTML(trucks, opt) {
    const admin = opt === true || !!(opt && opt.admin), myArea = opt && opt.myArea;
    const kinds = {}, areas = {}; let same = 0, other = 0;
    trucks.forEach(t => t.bags.forEach(b => {
      const x = kinds[b.k.key] || (kinds[b.k.key] = { k: b.k, n: 0 }); x.n++;
      if (b.mine) return;
      if (admin) { if (b.area_name) areas[b.area_name] = (areas[b.area_name] || 0) + 1; }
      else if (myArea) { Number(b.area_id) === Number(myArea) ? same++ : other++; }
    }));
    let h = Object.values(kinds).map(x => `<span class="pk-chip" style="--c:${x.k.color}"><em>${esc(x.k.label)}</em>${esc(x.k.name)} ${x.n}</span>`).join('');
    if (admin) h += Object.entries(areas).map(([a, n]) => `<span class="pk-chip area">📍 ${esc(a)}: ${n}</span>`).join('');
    else {
      if (same) h += `<span class="pk-chip area"><span class="pk-dot"></span>Aapke area ke dukaandaar: ${same}</span>`;
      if (other) h += `<span class="pk-chip area">🚚 Isi pickup ke aur dukaandaar: ${other}</span>`;
    }
    return h ? `<div class="pk-legend">${h}</div>` : '';
  }

  // renders trucks into el with incremental animations. returns {newTruck, added}
  function renderScene(el, trucks, o) {
    const st = el._pk || (el._pk = { mine: 0, nos: [], pct: {}, mineBefore: {}, rendered: false });
    const mineIdx = {}; let acc = 0;
    trucks.forEach(t => { mineIdx[t.no] = acc; acc += t.bags.filter(b => b.mine).length; });
    const totalMine = acc;
    const oo = Object.assign({}, o, { mineIdx });
    // keep any 'leaving' trucks out of the way
    el.innerHTML = trucks.map(t => truckHTML(t, o.cap, st, oo)).join('');
    const newTruck = st.rendered && trucks.some(t => !st.nos.includes(t.no));
    const added = Math.max(0, totalMine - st.mine);
    requestAnimationFrame(() => requestAnimationFrame(() => el.querySelectorAll('.pk-bar > span').forEach(s => s.style.width = s.dataset.w + '%')));
    setTimeout(() => el.querySelectorAll('.pk-truck.driving').forEach(x => x.classList.remove('driving')), 1150);
    if (added) setTimeout(() => el.querySelectorAll('.pk-body').forEach(b => { b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump'); }), 800);
    trucks.forEach(t => st.pct[t.no] = Math.min(100, Math.round(t.bags.length / o.cap * 100)));
    st.nos = trucks.map(t => t.no); st.mine = totalMine; st.rendered = true;
    return { newTruck, added };
  }
  function driveAway(el) {
    return new Promise(res => {
      el.querySelectorAll('.pk-truck').forEach((t, i) => setTimeout(() => { t.classList.add('driving', 'leave'); }, i * 250));
      setTimeout(res, 1900 + el.querySelectorAll('.pk-truck').length * 250);
    });
  }

  // ---------- state / data ----------
  const S = { ctx: null, ctxAt: 0, ctxKey: '', busy: null };

  // g = {routeId} -> whole pickup (many areas)   |   {areaId} -> area with no route (own pickup)
  async function fetchLoad(g) {
    if (typeof g === 'number') g = { routeId: g };
    let q = sb.from('orders')
      .select('id,order_number,items,bags,shop_name,area_id,area_name,created_at,status,customer_name,pickup_no')
      .in('status', OPEN).order('created_at', { ascending: true });
    q = g.routeId ? q.eq('route_id', g.routeId) : q.eq('area_id', g.areaId).is('route_id', null);
    const { data } = await q;
    const out = [];
    (data || []).forEach(o => {
      const meta = { order_id: o.id, shop_name: o.shop_name || o.customer_name, area_name: o.area_name, area_id: o.area_id };
      let bags = bagsFromItems(o.items, meta);
      const want = Number(o.bags) || 0;
      while (bags.length < want) bags.push(Object.assign({ k: { key: 'x', label: '•', name: 'Maal', color: '#64748b' } }, meta));
      bags.forEach(b => out.push(b));
    });
    return { bags: out, orders: data || [] };
  }

  // shopkeeper -> area -> route -> live load
  async function getCtx(force) {
    const shop = SG.getShop && SG.getShop();
    if (!shop) return null;
    const key = shop.id + ':' + shop.area_id;
    if (!force && S.ctx && S.ctxKey === key && Date.now() - S.ctxAt < 20000) return S.ctx;
    if (S.busy && !force) return S.busy;
    S.busy = (async () => {
      let area = null, route = null, existing = [];
      if (shop.area_id) {
        const r = await sb.from('areas').select('*, pickup_routes(*)').eq('id', shop.area_id).maybeSingle();
        area = r.data || null;
        route = area && area.pickup_routes && area.pickup_routes.active !== false ? area.pickup_routes : null;
      }
      // pickup group: the route (several areas together) or, if the area has no route, the area itself
      const group = area ? (route ? { routeId: route.id } : { areaId: area.id }) : null;
      if (group) existing = (await fetchLoad(group)).bags;
      S.ctx = { shop, area, route, group, existing, cap: area ? (route ? Number(route.capacity) || DEFAULT_CAP : Number(area.own_capacity) || DEFAULT_CAP) : 0,
        vehicle: (route && route.vehicle_name) || 'Mahindra Pickup' };
      S.ctxAt = Date.now(); S.ctxKey = key; S.busy = null;
      return S.ctx;
    })();
    return S.busy;
  }

  // ---------- mini bar (shopkeepers; website) ----------
  async function refreshMini(bump) {
    let el = document.getElementById('pkMini');
    const shop = SG.getShop && SG.getShop();
    if (!shop || !document.getElementById('sgHeader')) { if (el) el.remove(); return; }
    const ctx = await getCtx();
    if (!ctx || !ctx.area) { if (el) el.remove(); return; }
    const mine = cartBags();
    const trucks = buildTrucks(ctx.existing, mine, ctx.cap);
    const { shown } = pickDisplay(trucks, ctx.cap, mine.length > 0);
    const t = shown[0];
    const pct = Math.min(100, Math.round(t.bags.length / ctx.cap * 100));
    const myHere = t.bags.filter(b => b.mine).length;
    const created = !el;
    if (!el) {
      el = document.createElement('div'); el.id = 'pkMini'; el.className = 'pk-mini';
      el.onclick = () => openCart();
      document.body.appendChild(el);
    }
    el.innerHTML = `<div class="pk-mini-top"><span>🚚 <b>Pickup #${t.no}</b> · ${esc(ctx.area.name)} · <b>${t.bags.length}/${ctx.cap}</b>${myHere ? ` <small>(aapke ${myHere})</small>` : ''}</span><span class="go">${mine.length ? 'Order ▸' : 'Dekho ▸'}</span></div>
      <div class="pk-mini-road"><div class="pk-mini-fill" data-w="${pct}"></div><div class="pk-mini-truck" data-w="${pct}">${MINI_SVG}</div></div>`;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const f = el.querySelector('.pk-mini-fill'), tr = el.querySelector('.pk-mini-truck');
      f.style.width = pct + '%'; tr.style.left = `calc((100% - 38px) * ${pct / 100})`;
    }));
    if (bump && !created) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
  }

  // ---------- homepage pickup section (shopkeepers) ----------
  function paintHomeNote(sec, shown, ctx) {
    const t = shown[0], last = shown[shown.length - 1], left = Math.max(0, ctx.cap - t.bags.length);
    const sameN = ctx.existing.filter(b => Number(b.area_id) === Number(ctx.area.id)).length;
    const el = sec.querySelector('#pkHomeNote'); if (!el) return;
    el.className = 'pk-note' + (shown.length > 1 ? ' good' : '');
    el.innerHTML = (sameN ? `Aapke area ke dukaandaaron ka <b>${sameN}</b> bori pehle se load hai. ` : '')
      + (shown.length > 1
        ? `Pickup #${t.no} <b>FULL</b> ho gaya - aapka bacha maal <b>naye Pickup #${last.no}</b> me load ho raha hai 🚚`
        : `Aapka <b>Pickup #${t.no}</b> abhi <b>${t.bags.length}/${ctx.cap}</b> bhar chuka hai - <b>${left}</b> bori ki jagah khali. Product me <b>ADD</b> dabate hi bori pickup me chadhti dikhegi.`);
  }

  async function refreshHome() {
    const sec = document.getElementById('sgPickupSection');
    if (!sec) return;
    const shop = SG.getShop && SG.getShop();
    if (!shop) { sec.style.display = 'none'; sec.innerHTML = ''; sec._pk = null; return; }
    const ctx = await getCtx(true);
    sec.style.display = '';
    if (!ctx.area) {
      sec.innerHTML = `<div class="pk-note warn">Namaste <b>${esc(shop.shop_name)}</b>! Aapka area abhi set nahi hai. Admin se sampark karein.</div>`;
      return;
    }
    const mine = cartBags();
    const trucks = buildTrucks(ctx.existing, mine, ctx.cap);
    const { shown, prevFull } = pickDisplay(trucks, ctx.cap, mine.length > 0);
    if (!sec.querySelector('#pkHomeScene')) {
      sec.innerHTML = `<h2>🚚 Aapka Pickup</h2>
        <div class="pk-scene"><div class="pk-scene-title">Namaste <b>${esc(shop.shop_name)}</b> <span class="pk-pill">📍 ${esc(ctx.area ? ctx.area.name : '')}</span><span class="pk-pill">${esc(ctx.vehicle)}</span></div>
        <div id="pkHomePrev"></div><div id="pkHomeScene"></div></div><div id="pkHomeLegend"></div><div class="pk-note" id="pkHomeNote"></div>`;
    }
    const scene = sec.querySelector('#pkHomeScene');
    renderScene(scene, shown, { cap: ctx.cap, myArea: ctx.area.id });
    sec.querySelector('#pkHomePrev').innerHTML = prevFull ? `<div class="pk-prevfull">✔ Pickup #1${prevFull > 1 ? '–#' + prevFull : ''} pehle hi FULL ho kar nikal chuka. Naya maal agle pickup me jayega.</div>` : '';
    sec.querySelector('#pkHomeLegend').innerHTML = legendHTML(shown, { myArea: ctx.area.id });
    paintHomeNote(sec, shown, ctx);
  }

  // ---------- fly animation (add to cart) ----------
  function fly(fromEl, product, count) {
    const n = Math.min(6, Math.max(1, Number(count) || 1));
    for (let i = 0; i < n; i++) setTimeout(() => flyOne(fromEl, product), i * 110);
  }
  function flyOne(fromEl, product) {
    try {
      if (!fromEl || !fromEl.getBoundingClientRect || !document.body.animate) return;
      const isShop = !!(SG.getShop && SG.getShop());
      const k = kindOf(product.name, product.id);
      const r = fromEl.getBoundingClientRect();
      const target = (isShop && document.querySelector('.pk-mini-truck')) || document.getElementById('cartBtn');
      if (!target) return;
      const t = target.getBoundingClientRect();
      const f = document.createElement('div');
      f.className = 'pk-fly' + (isShop ? '' : ' box');
      f.style.setProperty('--c', k.color);
      f.innerHTML = `<i>${esc(k.label)}</i>`;
      f.style.left = (r.left + r.width / 2 - 17) + 'px'; f.style.top = (r.top + r.height / 2 - 19) + 'px';
      document.body.appendChild(f);
      const dx = t.left + t.width / 2 - (r.left + r.width / 2), dy = t.top + t.height / 2 - (r.top + r.height / 2);
      const a = f.animate([
        { transform: 'translate(0,0) scale(1) rotate(0)', opacity: 1 },
        { transform: `translate(${dx * .45}px,${Math.min(dy, 0) - 120}px) scale(1.25) rotate(-18deg)`, opacity: 1, offset: .45 },
        { transform: `translate(${dx}px,${dy}px) scale(.55) rotate(12deg)`, opacity: .95 }
      ], { duration: 850, easing: 'cubic-bezier(.45,.05,.55,.95)' });
      a.onfinish = () => { f.remove(); target.classList.remove('sg-cart-bump'); void target.offsetWidth; target.classList.add('sg-cart-bump'); };
    } catch (e) { /* animation must never break cart */ }
  }

  // ---------- cart drawer (both shopkeeper & retail) ----------
  function itemRow(it, shop) {
    const k = kindOf(it.name, it.id);
    return `<div class="cart-item" data-id="${it.id}">
      <img src="${esc(it.image_url || '')}" alt="${esc(it.name)}">
      <div class="info">
        <div class="nm">${esc(it.name)}</div>
        <div style="font-size:12px;color:#6b7280">${esc(it.weight || '1 kg')}${shop ? ` · <span style="color:${k.color};font-weight:700">${k.label}</span> bori` : ''}</div>
        <div class="pr">${SG.money(it.price)} × ${it.qty} = <b>${SG.money(it.price * it.qty)}</b></div>
        <div class="qty">
          <button data-act="dec">−</button>
          ${shop ? `<input data-act="set" type="number" min="1" value="${it.qty}" style="width:58px;text-align:center;border:1px solid #d1d5db;border-radius:6px;padding:3px 2px;font-weight:700">` : `<span>${it.qty}</span>`}
          <button data-act="inc">+</button>
          ${shop ? '<button data-act="inc10" style="font-size:11px;width:auto;padding:0 7px">+10</button><button data-act="inc20" style="font-size:11px;width:auto;padding:0 7px">+20</button><button data-act="inc50" style="font-size:11px;width:auto;padding:0 7px">+50</button>' : ''}
          <button class="rm" data-act="rm" title="Remove">🗑</button>
        </div>
      </div></div>`;
  }

  async function openCart(opts) {
    opts = opts || {};
    const customer = SG.getCustomer();
    if (!customer) { SG.toast('Pehle login kijiye', 'info'); openLoginModal(); return; }
    document.querySelectorAll('.pk-drawer-bd, .pk-drawer').forEach(x => x.remove());
    const shop = SG.getShop && SG.getShop();
    const backdrop = document.createElement('div'); backdrop.className = 'sg-drawer-backdrop pk-drawer-bd';
    const drawer = document.createElement('aside'); drawer.className = 'sg-drawer pk-drawer pk-wide';
    drawer.innerHTML = `
      <div class="sg-drawer-header"><h3 style="display:flex;align-items:center;gap:8px">${shop ? '🚚 Pickup & Cart' : '🛵 Delivery Cart'}</h3>
        <button class="close" id="pkClose">&times;</button></div>
      <div class="sg-drawer-body" id="pkBody"></div>
      <div class="sg-drawer-footer" id="pkFoot"></div>`;
    document.body.appendChild(backdrop); document.body.appendChild(drawer);
    const close = () => { backdrop.remove(); drawer.remove(); };
    backdrop.onclick = close; drawer.querySelector('#pkClose').onclick = close;
    const body = drawer.querySelector('#pkBody'), foot = drawer.querySelector('#pkFoot');
    let ctx = null;
    if (shop) { body.innerHTML = '<p style="text-align:center;padding:30px;color:#64748b">Pickup load dekh rahe hain…</p>'; ctx = await getCtx(true); }
    let busy = false;

    const paint = (first) => {
      const cart = SG.getCart();
      const total = SG.cartTotal();
      if (!cart.length) {
        body.innerHTML = `<div class="empty" style="text-align:center;padding:40px 10px"><p>Cart khali hai</p></div>`;
        foot.innerHTML = '';
        return;
      }
      if (first || !body.querySelector('#pkItems')) {
        body.innerHTML = `<div id="pkTop"></div><div id="pkItems"></div>`;
      }
      const top = body.querySelector('#pkTop');
      if (shop) paintShopTop(top, cart, ctx);
      else paintBikeTop(top, cart);
      body.querySelector('#pkItems').innerHTML = cart.map(i => itemRow(i, !!shop)).join('');
      const bags = cartBagCount(cart);
      foot.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
          <span>${shop ? `<b>${bags}</b> bori · Total:` : 'Total:'}</span><b style="font-size:18px">${SG.money(total)}</b></div>
        ${shop
          ? `<button class="sg-btn pk-confirm-btn" id="pkConfirm" style="width:100%" >✅ Confirm Order (Cash on Delivery)</button>
             <p style="font-size:11px;color:#64748b;text-align:center;margin-top:6px">Address / area dobara nahi poochhenge - seedha order ho jayega.</p>`
          : `<button class="sg-btn sg-btn-primary" id="pkCheckout" style="width:100%">Proceed to Checkout</button>`}`;
      const cb = foot.querySelector('#pkCheckout');
      if (cb) cb.onclick = () => { close(); (opts.openCheckout || window.openCheckout)(); };
      const cf = foot.querySelector('#pkConfirm');
      if (cf) cf.onclick = () => placeShopOrder(drawer, ctx, close);
    };

    function paintShopTop(top, cart, ctx) {
      if (!ctx || !ctx.area) {
        top.innerHTML = `<div class="pk-note warn">Aapka area set nahi hai. Order ho jayega, admin pickup tay karega.</div>`;
        return;
      }
      const mine = cartBags(cart);
      const trucks = buildTrucks(ctx.existing, mine, ctx.cap);
      const { shown, prevFull } = pickDisplay(trucks, ctx.cap, true);
      if (!top.querySelector('.pk-scene')) {
        top.innerHTML = `<div class="pk-scene"><div class="pk-scene-title"><span class="pk-shopbadge">🏪 ${esc(shop.shop_name)}</span><span class="pk-pill">📍 ${esc(ctx.area ? ctx.area.name : '')}</span><span class="pk-pill">${esc(ctx.vehicle)}</span></div>
          <div id="pkPrev"></div><div id="pkScene"></div></div><div id="pkLegend"></div><div id="pkNote"></div>`;
      }
      const res = renderScene(top.querySelector('#pkScene'), shown, { cap: ctx.cap, myArea: ctx.area.id });
      top.querySelector('#pkPrev').innerHTML = prevFull ? `<div class="pk-prevfull">✔ Pickup #1${prevFull > 1 ? '–#' + prevFull : ''} pehle se FULL (dusre dukaandaaron ka maal). Aapka maal <b>Pickup #${shown[0].no}</b> me.</div>` : '';
      top.querySelector('#pkLegend').innerHTML = legendHTML(shown, { myArea: ctx.area.id });
      const t0 = shown[0], last = shown[shown.length - 1];
      let msg, cls = '';
      if (shown.length > 1) { msg = `Pickup #${t0.no} <b>FULL</b> ho gaya - bacha hua maal <b>naye Pickup #${last.no}</b> me load ho raha hai 🚚`; cls = 'good'; }
      else if (t0.bags.length >= ctx.cap) { msg = `Pickup #${t0.no} bilkul <b>FULL</b> ✔ - bahut badhiya!`; cls = 'good'; }
      else msg = `Pickup #${t0.no}: <b>${t0.bags.length}/${ctx.cap}</b> bori bhar gayi (aapki <b>${mine.length}</b>). <b>${ctx.cap - t0.bags.length}</b> bori ki jagah abhi khali.`;
      top.querySelector('#pkNote').innerHTML = `<div class="pk-note ${cls}">${msg}</div>`;
      if (res.newTruck) SG.toast(`Pickup full! Naya Pickup #${last.no} aa gaya 🚚`, 'success');
    }

    function paintBikeTop(top, cart) {
      const n = cart.reduce((s, i) => s + i.qty, 0);
      if (!top.querySelector('.pk-bike')) {
        top.innerHTML = `<div class="pk-scene"><div class="pk-scene-title">🛵 Aapka order bike se deliver hoga</div>
          <div class="pk-bike enter driving"><div class="pk-bike-wrap"><div class="pk-bike-rider"></div>
          <div class="pk-bike-speed"><span></span><span style="width:70%"></span><span></span></div></div><div class="pk-road"></div></div></div>
          <div class="pk-note good" id="pkBikeNote"></div>`;
        setTimeout(() => top.querySelectorAll('.pk-bike.driving').forEach(x => x.classList.remove('driving')), 1100);
      }
      const bikeEl = top.querySelector('.pk-bike'); const prev = bikeEl._n || 0;
      top.querySelector('.pk-bike-rider').innerHTML = bikeSVG(n, prev);
      if (n > prev) { bikeEl.classList.remove('bump'); void bikeEl.offsetWidth; bikeEl.classList.add('bump'); }
      bikeEl._n = n;
      top.querySelector('#pkBikeNote').innerHTML = `<b>${n}</b> item bike par load ho gaye - delivery ke liye taiyaar! Neeche <b>Checkout</b> dabayein.`;
    }

    body.addEventListener('click', (e) => {
      const itemEl = e.target.closest('.cart-item'); if (!itemEl) return;
      const act = e.target.dataset.act; if (!act || act === 'set') return;
      const id = Number(itemEl.dataset.id);
      const c = SG.getCart().find(i => i.id === id); const q = c ? c.qty : 1;
      if (act === 'inc') SG.updateCartQty(id, q + 1);
      if (act === 'inc10') SG.updateCartQty(id, q + 10);
      if (act === 'inc20') SG.updateCartQty(id, q + 20);
      if (act === 'inc50') SG.updateCartQty(id, q + 50);
      if (act === 'dec') q <= 1 ? SG.removeFromCart(id) : SG.updateCartQty(id, q - 1);
      if (act === 'rm') SG.removeFromCart(id);
      paint(false);
    });
    body.addEventListener('change', (e) => {
      if (e.target.dataset.act !== 'set') return;
      const id = Number(e.target.closest('.cart-item').dataset.id);
      SG.updateCartQty(id, Math.max(1, parseInt(e.target.value) || 1));
      paint(false);
    });
    paint(true);
  }

  // ---------- shopkeeper confirm: no address form, direct order ----------
  async function placeShopOrder(drawer, ctx0, closeDrawer) {
    const shop = SG.getShop(); const cart = SG.getCart();
    if (!shop || !cart.length) return;
    const btn = drawer.querySelector('#pkConfirm');
    btn.disabled = true; btn.innerHTML = '<span class="sg-loader"></span> Order ho raha hai…';
    try {
      const ctx = await getCtx(true);                    // fresh load (someone may have ordered meanwhile)
      const mine = cartBags(cart);
      let pickupNo = null;
      if (ctx.area) {
        const trucks = buildTrucks(ctx.existing, mine, ctx.cap);
        const t = trucks.find(x => x.bags.some(b => b.mine)); pickupNo = t ? t.no : 1;
      }
      const subtotal = SG.cartTotal();
      const orderNumber = 'SG-' + Date.now();
      const { data: order, error } = await sb.from('orders').insert({
        order_number: orderNumber,
        customer_phone: shop.phone,
        customer_name: shop.owner_name || shop.shop_name,
        address: shop.address || (ctx.area ? ctx.area.name : ''),
        pincode: shop.pincode || (ctx.area && ctx.area.pincode) || '',
        ward_no: shop.ward || '',
        items: cart, subtotal, shipping: 0, total: subtotal,
        payment_method: 'COD', payment_status: 'COD', status: 'Pending',
        customer_type: 'shopkeeper', shop_name: shop.shop_name,
        area_id: ctx.area ? ctx.area.id : null, area_name: ctx.area ? ctx.area.name : null,
        route_id: ctx.route ? ctx.route.id : null, route_name: ctx.route ? ctx.route.name : null,
        bags: mine.length, pickup_no: pickupNo
      }).select().single();
      if (error) throw error;

      // finale: pickup drives away with the load
      const sc = drawer.querySelector('#pkScene');
      if (sc) { await driveAway(sc); }
      SG.setCart([]); S.ctxAt = 0;
      closeDrawer();
      showShopSuccess(order, ctx, mine.length, pickupNo);
    } catch (e) {
      console.error(e);
      SG.toast((e && e.message) || 'Order fail hua', 'error');
      btn.disabled = false; btn.textContent = '✅ Confirm Order (Cash on Delivery)';
    }
  }
  function showShopSuccess(order, ctx, bags, pickupNo) {
    const ov = document.createElement('div'); ov.className = 'sg-modal-backdrop';
    ov.innerHTML = `<div class="sg-modal"><div class="sg-modal-body pk-done-wrap">
      <div class="pk-scene" style="margin-bottom:8px"><div class="pk-truck enter driving"><div class="pk-body" style="padding-bottom:13px"><div class="pk-bed" style="min-height:36px;display:flex;align-items:flex-end;gap:3px;padding:4px">
        ${Array.from({ length: Math.min(bags, 12) }, (_, i) => `<b class="pk-sack mine pop" style="--c:#16a34a;--d:${i * .05}s;width:20px;height:22px"><i style="font-size:9px">✓</i></b>`).join('')}</div>
        <div class="pk-cab">${CAB_SVG}</div><i class="pk-wheel w1"></i><i class="pk-wheel w2"></i></div><div class="pk-road"></div></div></div>
      <h2>Order Confirm! ✅</h2>
      <p style="color:#6b7280">Order No: <b>${esc(order.order_number)}</b></p>
      <p style="margin:8px 0"><b>${bags}</b> bori${pickupNo ? ` · <b>Pickup #${pickupNo}</b>` : ''}${ctx.area ? ` · ${esc(ctx.area.name)}` : ''}</p>
      <p style="margin:6px 0">Total: <b>${SG.money(order.total)}</b> (Cash on Delivery)</p>
      <p style="font-size:13px;color:#475569">Aapka maal pickup me load ho gaya. Hum <b>${esc(order.customer_phone)}</b> par sampark karenge.</p>
      <div style="display:flex;gap:8px;margin-top:16px"><a class="sg-btn sg-btn-outline" href="/pages/track.html?o=${esc(order.order_number)}">Track Order</a>
      <button class="sg-btn sg-btn-primary" id="pkOk">Done</button></div></div></div>`;
    document.body.appendChild(ov);
    ov.querySelector('#pkOk').onclick = () => { ov.remove(); refreshMini(); refreshHome(); };
  }

  // ---------- wiring ----------
  async function addProduct(product, fromEl, buyNow, qty) {
    qty = Math.max(1, Math.min(5000, parseInt(qty) || 1));
    if (!SG.getCustomer()) {
      SG.pendingAdd = { id: product.id, buy: !!buyNow, qty };
      SG.toast('Cart me add karne se pehle login kijiye', 'info');
      openLoginModal();
      return false;
    }
    SG.addToCart(product, qty);
    await sleep(60);
    fly(fromEl, product, qty);
    SG.toast(qty > 1 ? `${qty} × ${product.name} cart me add hua` : `${product.name} cart me add hua`, 'success');
    if (buyNow) { await sleep(500); window.openCheckout(); }
    return true;
  }

  // ---------- shopkeeper product card: quantity stepper + quick chips (replaces BULK ORDER) ----------
  function shopActionsHTML(p) {
    const inCart = (SG.getCart().find(i => i.id === p.id) || {}).qty || 0;
    return `<div class="pk-qty" data-price="${Number(p.price) || 0}">
      <div class="pk-qty-top"><span class="pk-qty-lbl">Kitni bori?</span><span class="pk-incart" ${inCart ? '' : 'hidden'}>🛒 Cart me: <b>${inCart}</b></span></div>
      <div class="pk-stepper">
        <button type="button" data-action="q-dec" aria-label="Kam karein">−</button>
        <input class="pk-qty-in" type="number" inputmode="numeric" min="1" max="5000" value="1" aria-label="Quantity">
        <button type="button" data-action="q-inc" aria-label="Zyada karein">+</button>
      </div>
      <div class="pk-chips">${[5, 10, 20, 50].map(n => `<button type="button" data-action="q-chip" data-n="${n}">+${n}</button>`).join('')}</div>
      <div class="pk-qty-sum">1 bori · ${SG.money(p.price)}</div>
    </div>
    <div class="actions">
      <button class="sg-btn sg-btn-primary pk-add" data-action="add">ADD <span class="pk-addn">1</span> BORI</button>
      <button class="sg-btn sg-btn-outline" data-action="buy">BUY NOW</button>
    </div>`;
  }
  function setQty(card, n, typing) {
    const box = card && card.querySelector('.pk-qty'); if (!box) return 1;
    n = Math.max(1, Math.min(5000, parseInt(n) || 1));
    const inp = box.querySelector('.pk-qty-in');
    if (!typing) inp.value = n;
    const el = card.querySelector('.pk-addn');
    if (el.textContent !== String(n)) { el.textContent = n; el.classList.remove('tick'); void el.offsetWidth; el.classList.add('tick'); }
    box.querySelector('.pk-qty-sum').innerHTML = `<b>${n}</b> bori · ${SG.money((Number(box.dataset.price) || 0) * n)}`;
    box.querySelectorAll('.pk-chips button').forEach(c => c.classList.toggle('on', Number(c.dataset.n) === n));
    return n;
  }
  function cardQty(card) { const i = card && card.querySelector('.pk-qty-in'); return i ? Math.max(1, parseInt(i.value) || 1) : 1; }
  function resetQty(card) { setQty(card, 1); }
  function handleQty(action, card, btn) {
    if (!['q-dec', 'q-inc', 'q-chip'].includes(action) || !card || !card.querySelector('.pk-qty-in')) return false;
    let n = cardQty(card);
    if (action === 'q-dec') n -= 1;
    if (action === 'q-inc') n += 1;
    if (action === 'q-chip') n += Number(btn.dataset.n) || 0;
    setQty(card, n);
    return true;
  }
  function updateCardBadges() {
    document.querySelectorAll('.sg-card .pk-qty').forEach(box => {
      const id = Number(box.closest('.sg-card').dataset.id);
      const q = (SG.getCart().find(i => i.id === id) || {}).qty || 0;
      const tag = box.querySelector('.pk-incart');
      tag.hidden = !q; tag.querySelector('b').textContent = q;
    });
  }

  function init() {
    if (!document.getElementById('sgHeader')) return;     // website only
    let lastCount = cartBagCount();
    document.addEventListener('input', (e) => {
      if (e.target.classList && e.target.classList.contains('pk-qty-in')) setQty(e.target.closest('.sg-card'), e.target.value, true);
    });
    document.addEventListener('sg:cart-changed', () => {
      updateCardBadges();
      const n = cartBagCount(); const grew = n > lastCount; lastCount = n;
      refreshMini(grew);
      if (document.getElementById('sgPickupSection')) refreshHomeLocal();
    });
    document.addEventListener('sg:auth-changed', () => { S.ctx = null; refreshMini(); refreshHome(); });
    setInterval(() => { if (!document.hidden && SG.getShop && SG.getShop()) { S.ctxAt = 0; refreshMini(); refreshHome(); } }, 30000);
    // pick up admin changes (new shopkeeper, area) made after last login
    (async () => {
      const was = !!SG.getShop();
      if (window.SGAuth && SGAuth.refreshShop && SG.getCustomer()) await SGAuth.refreshShop();
      if (was !== !!SG.getShop() && window.renderProducts) await renderProducts();   // card buttons differ for shopkeepers
      refreshMini(); refreshHome();
    })();
  }
  async function refreshHomeLocal() {        // cheap re-render (no refetch) when cart changes
    const sec = document.getElementById('sgPickupSection');
    if (!sec || !sec._pk && !sec.querySelector('#pkHomeScene')) return;
    const ctx = S.ctx; if (!ctx || !ctx.area) return;
    const mine = cartBags();
    const trucks = buildTrucks(ctx.existing, mine, ctx.cap);
    const { shown, prevFull } = pickDisplay(trucks, ctx.cap, mine.length > 0);
    renderScene(sec.querySelector('#pkHomeScene'), shown, { cap: ctx.cap, myArea: ctx.area.id });
    sec.querySelector('#pkHomeLegend').innerHTML = legendHTML(shown, { myArea: ctx.area.id });
    sec.querySelector('#pkHomePrev').innerHTML = prevFull ? `<div class="pk-prevfull">✔ Pickup #1${prevFull > 1 ? '–#' + prevFull : ''} pehle hi FULL ho kar nikal chuka.</div>` : '';
    paintHomeNote(sec, shown, ctx);
  }

  window.SGPickup = {
    OPEN, kindOf, bagsFromItems, buildTrucks, pickDisplay, renderScene, legendHTML, fetchLoad,
    cartBags, cartBagCount, openCart, addProduct, fly, shopActionsHTML, handleQty, cardQty, resetQty, updateCardBadges, refreshMini, refreshHome, getCtx, init, esc, geom
  };
  document.addEventListener('DOMContentLoaded', init);
})();
