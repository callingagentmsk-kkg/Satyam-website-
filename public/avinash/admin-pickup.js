// ============================================================
// SATYAM GOLD - Admin: Dukaandaar, Area & Routes, Pickup Planner
// (uses helpers from admin.js: toast, escapeHtml, money, debounce)
// ============================================================
(function () {
  const $ = (id) => document.getElementById(id);
  const E = (s) => escapeHtml(s);
  let _routes = [], _areas = [], _shops = [];

  async function loadBase() {
    const [r, a] = await Promise.all([
      sb.from('pickup_routes').select('*').order('id'),
      sb.from('areas').select('*').order('name')
    ]);
    if (r.error || a.error) {
      const msg = (r.error || a.error).message || '';
      toast('DB error: ' + msg + ' - supabase/pickup_update.sql run karein', 'error');
    }
    _routes = r.data || []; _areas = a.data || [];
  }
  const routeName = (id) => (_routes.find(x => x.id === id) || {}).name || '-';
  const areaById = (id) => _areas.find(x => x.id === id);
  const closeModal = (id) => { const m = $(id); if (m) m.remove(); };
  function modal(id, title, bodyHtml, saveFn, saveLabel) {
    closeModal(id);
    document.body.insertAdjacentHTML('beforeend', `
      <div class="modal-bg" id="${id}"><div class="modal">
        <div class="modal-header"><h3>${title}</h3><span class="close-x" onclick="document.getElementById('${id}').remove()">&times;</span></div>
        <div class="modal-body">${bodyHtml}</div>
        <div class="modal-footer">
          <button class="btn btn-secondary" onclick="document.getElementById('${id}').remove()">Cancel</button>
          <button class="btn btn-success" id="${id}Save">${saveLabel || '💾 Save'}</button>
        </div></div></div>`);
    $(id + 'Save').onclick = saveFn;
  }

  // ============================================================
  // ROUTES + AREAS
  // ============================================================
  window.loadRoutes = async function () {
    await loadBase();
    const { data: open } = await sb.from('orders').select('route_id,bags').in('status', SGPickup.OPEN).not('route_id', 'is', null);
    const load = {}; (open || []).forEach(o => load[o.route_id] = (load[o.route_id] || 0) + (Number(o.bags) || 0));
    $('routesTable').innerHTML = _routes.length ? `
      <thead><tr><th>Route</th><th>Gadi</th><th>Capacity (bori)</th><th>Abhi load</th><th>Areas</th><th>Status</th><th></th></tr></thead>
      <tbody>${_routes.map(r => {
      const cap = Number(r.capacity) || 50, n = load[r.id] || 0;
      return `<tr><td><b>${E(r.name)}</b></td><td>${E(r.vehicle_name || '')}</td><td>${cap}</td>
        <td>${n} <small style="color:#64748b">(${Math.floor(n / cap)} full + ${n % cap})</small></td>
        <td><small>${_areas.filter(a => a.route_id === r.id).map(a => E(a.name)).join(', ') || '-'}</small></td>
        <td>${r.active !== false ? '<span class="badge b-delivered">Active</span>' : '<span class="badge b-cancelled">Off</span>'}</td>
        <td><button class="btn btn-primary btn-sm" onclick="openRouteForm(${r.id})">✏️</button>
        <button class="btn btn-danger btn-sm" onclick="deleteRoute(${r.id})">🗑</button></td></tr>`;
    }).join('')}</tbody>` : '<tr><td>Koi route nahi - "+ Add Route" dabayein</td></tr>';

    $('areasTable').innerHTML = _areas.length ? `
      <thead><tr><th>Area</th><th>Pincode</th><th>Pickup</th><th>Status</th><th></th></tr></thead>
      <tbody>${_areas.map(a => `<tr><td><b>${E(a.name)}</b></td><td>${E(a.pincode || '')}</td>
        <td>${a.route_id ? '🔗 ' + E(routeName(a.route_id)) + ' <small style="color:#64748b">(shared)</small>' : '🚚 Apna alag pickup <small style="color:#64748b">(' + (a.own_capacity || 50) + ' bori)</small>'}</td>
        <td>${a.active !== false ? '<span class="badge b-delivered">Active</span>' : '<span class="badge b-cancelled">Off</span>'}</td>
        <td><button class="btn btn-primary btn-sm" onclick="openAreaForm(${a.id})">✏️</button>
        <button class="btn btn-danger btn-sm" onclick="deleteArea(${a.id})">🗑</button></td></tr>`).join('')}</tbody>`
      : '<tr><td>Koi area nahi - "+ Add Area" dabayein</td></tr>';
  };

  window.openRouteForm = function (id) {
    const r = id ? _routes.find(x => x.id === id) : { vehicle_name: 'Mahindra Pickup', capacity: 50, active: true };
    modal('routeModal', id ? 'Edit Route' : 'Add Route', `
      <div class="field"><label>Route ka naam</label><input id="rfName" value="${E(r.name || '')}" placeholder="e.g. Khagaria Route"></div>
      <div class="field-row">
        <div class="field"><label>Gadi ka naam</label><input id="rfVeh" value="${E(r.vehicle_name || '')}"></div>
        <div class="field"><label>Ek pickup me kitni bori (capacity)</label><input id="rfCap" type="number" min="1" value="${r.capacity || 50}"></div>
      </div>
      <div class="field"><label>Status</label><select id="rfAct"><option value="true" ${r.active !== false ? 'selected' : ''}>Active</option><option value="false" ${r.active === false ? 'selected' : ''}>Off</option></select></div>
      <p style="font-size:12px;color:#64748b">Capacity bharte hi naya Pickup #2, #3 ... apne aap dikhega.</p>`, async () => {
      const obj = { name: $('rfName').value.trim(), vehicle_name: $('rfVeh').value.trim() || 'Mahindra Pickup', capacity: Math.max(1, parseInt($('rfCap').value) || 50), active: $('rfAct').value === 'true' };
      if (!obj.name) return toast('Route ka naam likhein', 'error');
      const res = id ? await sb.from('pickup_routes').update(obj).eq('id', id) : await sb.from('pickup_routes').insert(obj);
      if (res.error) return toast(res.error.message, 'error');
      toast('Route save ho gaya', 'success'); closeModal('routeModal'); loadRoutes();
    });
  };
  window.deleteRoute = async function (id) {
    if (!confirm('Route delete karein? (Is route ke areas "no route" ho jayenge)')) return;
    const { error } = await sb.from('pickup_routes').delete().eq('id', id);
    if (error) return toast(error.message, 'error');
    toast('Deleted', 'success'); loadRoutes();
  };
  window.openAreaForm = function (id) {
    const a = id ? _areas.find(x => x.id === id) : { active: true };
    modal('areaModal', id ? 'Edit Area' : 'Add Area', `
      <div class="field"><label>Area / Gaon / Bazar ka naam</label><input id="afName" value="${E(a.name || '')}"></div>
      <div class="field-row">
        <div class="field"><label>Pincode</label><input id="afPin" value="${E(a.pincode || '')}" maxlength="6"></div>
        <div class="field"><label>Kis pickup me jayega</label>
          <select id="afRoute"><option value="">🚚 Apna alag pickup (sirf is area ka)</option>${_routes.map(r => `<option value="${r.id}" ${a.route_id === r.id ? 'selected' : ''}>🔗 ${E(r.name)} wale pickup se jodo (${r.capacity} bori)</option>`).join('')}</select></div>
      </div>
      <div class="field" id="afCapWrap"><label>Alag pickup ki capacity (kitni bori)</label><input id="afCap" type="number" min="1" value="${a.own_capacity || 50}"></div>
      <div class="field"><label>Status</label><select id="afAct"><option value="true" ${a.active !== false ? 'selected' : ''}>Active</option><option value="false" ${a.active === false ? 'selected' : ''}>Off</option></select></div>
      <div class="pk-note">💡 <b>Alag pickup</b>: sirf isi area ke dukaandaar ka maal alag gadi me (chhota area ho to 180 jaisa bhara load nahi dikhega).<br>
      💡 <b>Jodo</b>: kai areas ek hi route chunenge to sabka maal ek hi pickup me saath load hoga. Dukaandaar ko sirf <i>apna area</i> dikhta hai, dusre areas ke naam nahi.</div>`, async () => {
      const obj = { name: $('afName').value.trim(), pincode: $('afPin').value.trim() || null, route_id: $('afRoute').value ? Number($('afRoute').value) : null, own_capacity: Math.max(1, parseInt($('afCap').value) || 50), active: $('afAct').value === 'true' };
      if (!obj.name) return toast('Area ka naam likhein', 'error');
      const res = id ? await sb.from('areas').update(obj).eq('id', id) : await sb.from('areas').insert(obj);
      if (res.error) return toast(res.error.message, 'error');
      toast('Area save ho gaya', 'success'); closeModal('areaModal'); loadRoutes();
    });
  };
  window.deleteArea = async function (id) {
    if (!confirm('Area delete karein?')) return;
    const { error } = await sb.from('areas').delete().eq('id', id);
    if (error) return toast(error.message, 'error');
    toast('Deleted', 'success'); loadRoutes();
  };

  // ============================================================
  // SHOPKEEPERS
  // ============================================================
  window.loadShops = async function () {
    await loadBase();
    const { data, error } = await sb.from('shopkeepers').select('*').order('created_at', { ascending: false });
    if (error) { toast('DB error: ' + error.message + ' - supabase/pickup_update.sql run karein', 'error'); }
    _shops = data || [];
    renderShops();
  };
  function renderShops() {
    const q = ($('shopSearch').value || '').toLowerCase().trim();
    const list = _shops.filter(s => !q || [s.shop_name, s.owner_name, s.phone, (areaById(s.area_id) || {}).name].join(' ').toLowerCase().includes(q));
    $('shopsTable').innerHTML = list.length ? `
      <thead><tr><th>Dukaan</th><th>Mobile</th><th>Address</th><th>Area → Route</th><th>Status</th><th></th></tr></thead>
      <tbody>${list.map(s => { const a = areaById(s.area_id); return `
        <tr><td><b>${E(s.shop_name)}</b><br><small style="color:#64748b">${E(s.owner_name || '')}</small></td>
        <td>${E(s.phone)}</td>
        <td><small>${E(s.address || '-')}${s.pincode ? '<br>' + E(s.pincode) : ''}${s.ward ? ' · Ward ' + E(s.ward) : ''}</small></td>
        <td>${a ? `📍 ${E(a.name)}<br><small>${a.route_id ? '🔗 ' + E(routeName(a.route_id)) : '🚚 alag pickup'}</small>` : '<span style="color:#dc2626">area set nahi</span>'}</td>
        <td>${s.active !== false ? '<span class="badge b-delivered">Active</span>' : '<span class="badge b-cancelled">Off</span>'}</td>
        <td style="white-space:nowrap"><button class="btn btn-primary btn-sm" onclick="openShopForm(${s.id})">✏️</button>
        <button class="btn btn-danger btn-sm" onclick="deleteShop(${s.id})">🗑</button></td></tr>`; }).join('')}</tbody>`
      : '<tr><td>Koi dukaandaar nahi - "+ Add Dukaandaar" dabayein</td></tr>';
  }
  document.addEventListener('DOMContentLoaded', () => {
    const s = $('shopSearch'); if (s) s.oninput = debounce(renderShops, 200);
    const r = $('plRefresh'); if (r) r.onclick = () => loadPlanner();
  });

  window.openShopForm = async function (id) {
    if (!_areas.length) await loadBase();
    const s = id ? _shops.find(x => x.id === id) : { active: true };
    modal('shopModal', id ? 'Edit Dukaandaar' : 'Add Dukaandaar', `
      <div class="field-row">
        <div class="field"><label>Dukaan ka naam *</label><input id="sfShop" value="${E(s.shop_name || '')}"></div>
        <div class="field"><label>Malik ka naam</label><input id="sfOwner" value="${E(s.owner_name || '')}"></div>
      </div>
      <div class="field"><label>Mobile number * <small style="color:#64748b">(isi number se login hoga)</small></label>
        <input id="sfPhone" maxlength="10" inputmode="numeric" value="${E(s.phone || '')}" ${id ? '' : ''}></div>
      <div class="field"><label>Area * <small style="color:#64748b">(isse pickup route tay hota hai)</small></label>
        <select id="sfArea"><option value="">-- area chunein --</option>${_areas.map(a => `<option value="${a.id}" ${s.area_id === a.id ? 'selected' : ''}>${E(a.name)} → ${a.route_id ? E(routeName(a.route_id)) : 'alag pickup'}</option>`).join('')}</select></div>
      <div class="field"><label>Address</label><textarea id="sfAddr" rows="2">${E(s.address || '')}</textarea></div>
      <div class="field-row">
        <div class="field"><label>Pincode</label><input id="sfPin" maxlength="6" value="${E(s.pincode || '')}"></div>
        <div class="field"><label>Ward No.</label><input id="sfWard" value="${E(s.ward || '')}"></div>
      </div>
      <div class="field-row">
        <div class="field"><label>Status</label><select id="sfAct"><option value="true" ${s.active !== false ? 'selected' : ''}>Active</option><option value="false" ${s.active === false ? 'selected' : ''}>Off (login block)</option></select></div>
        <div class="field"><label>Notes</label><input id="sfNotes" value="${E(s.notes || '')}"></div>
      </div>`, async () => {
      const phone = $('sfPhone').value.replace(/\D/g, '').slice(-10);
      const obj = {
        shop_name: $('sfShop').value.trim(), owner_name: $('sfOwner').value.trim() || null, phone,
        area_id: $('sfArea').value ? Number($('sfArea').value) : null,
        address: $('sfAddr').value.trim() || null, pincode: $('sfPin').value.trim() || null, ward: $('sfWard').value.trim() || null,
        active: $('sfAct').value === 'true', notes: $('sfNotes').value.trim() || null
      };
      if (!obj.shop_name) return toast('Dukaan ka naam likhein', 'error');
      if (phone.length !== 10) return toast('10 digit ka mobile number daalein', 'error');
      if (!obj.area_id) return toast('Area chunein', 'error');
      const res = id ? await sb.from('shopkeepers').update(obj).eq('id', id) : await sb.from('shopkeepers').insert(obj);
      if (res.error) return toast(res.error.message.includes('duplicate') ? 'Ye mobile number pehle se hai' : res.error.message, 'error');
      toast('Dukaandaar save ho gaya ✅', 'success'); closeModal('shopModal'); loadShops();
    });
  };
  window.deleteShop = async function (id) {
    if (!confirm('Dukaandaar delete karein?')) return;
    const { error } = await sb.from('shopkeepers').delete().eq('id', id);
    if (error) return toast(error.message, 'error');
    toast('Deleted', 'success'); loadShops();
  };

  // ============================================================
  // PICKUP PLANNER (route-wise live trucks)
  // ============================================================
  window.loadPlanner = async function () {
    const wrap = $('plistWrap');
    wrap.innerHTML = '<p style="padding:20px;color:#64748b">Load ho raha hai…</p>';
    await loadBase();
    // groups: every route (many areas share one pickup) + every area WITHOUT a route (its own pickup)
    const groups = [];
    _routes.forEach(r => groups.push({
      key: 'r' + r.id, fetch: { routeId: r.id }, title: r.name, off: r.active === false, vehicle: r.vehicle_name,
      cap: Number(r.capacity) || 50, areas: _areas.filter(a => a.route_id === r.id).map(a => a.name), shared: true, disp: { route_id: r.id }
    }));
    _areas.filter(a => !a.route_id).forEach(a => groups.push({
      key: 'a' + a.id, fetch: { areaId: a.id }, title: a.name + ' (alag pickup)', off: a.active === false, vehicle: 'Mahindra Pickup',
      cap: Number(a.own_capacity) || 50, areas: [a.name], shared: false, disp: { area_id: a.id }
    }));
    if (!groups.length) { wrap.innerHTML = '<div class="admin-card">Pehle "Area & Routes" me area / route banayein.</div>'; return; }
    const data = await Promise.all(groups.map(g => SGPickup.fetchLoad(g.fetch)));
    wrap.innerHTML = groups.map((g, i) => {
      const { bags, orders } = data[i];
      return `<div class="admin-card" data-g="${g.key}">
        <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;align-items:center">
          <h3>${g.shared ? '🔗' : '🚚'} ${E(g.title)} ${g.off ? '<span class="badge b-cancelled">Off</span>' : ''}</h3>
          <span style="font-size:12px;color:#475569">${E(g.vehicle || '')} · capacity <b>${g.cap}</b> bori · <b>${bags.length}</b> bori load · <b>${orders.length}</b> order</span>
        </div>
        <p style="font-size:12px;color:#64748b;margin:2px 0 8px">📍 ${g.areas.length ? g.areas.map(E).join(' + ') : 'koi area nahi jura'}${g.shared && g.areas.length > 1 ? ' <b>(ek hi pickup me saath load)</b>' : ''}</p>
        <div class="pk-scene"><div class="pl-scene"></div></div>
        <div class="pl-legend"></div>
        ${orders.length ? `<table class="pk-orders-mini"><thead><tr><th>Order</th><th>Dukaan</th><th>Area</th><th>Bori</th><th>Pickup</th><th>Status</th></tr></thead><tbody>${orders.map(o => `
          <tr><td>${E(o.order_number)}</td><td>${E(o.shop_name || o.customer_name || '')}</td><td>${E(o.area_name || '')}</td><td><b>${o.bags || 0}</b></td><td>#${o.pickup_no || '-'}</td><td>${statusBadge(o.status)}</td></tr>`).join('')}</tbody></table>
          <button class="btn btn-success btn-sm" onclick='dispatchGroup(${JSON.stringify(g.disp)})'>🚀 Dispatch: sab open orders ko "Shipped" karein</button>` : '<p style="color:#94a3b8;font-size:13px">Abhi koi open order nahi.</p>'}
      </div>`;
    }).join('');
    groups.forEach((g, i) => {
      const card = wrap.querySelector(`[data-g="${g.key}"]`);
      const trucks = SGPickup.buildTrucks(data[i].bags, [], g.cap);
      SGPickup.renderScene(card.querySelector('.pl-scene'), trucks, { cap: g.cap, admin: true });
      card.querySelector('.pl-legend').innerHTML = SGPickup.legendHTML(trucks, true);
    });
  };

  window.dispatchGroup = async function (disp) {
    if (!confirm('Is pickup ke saare open orders "Shipped" ho jayenge aur pickup khali ho jayega. Pakka?')) return;
    let q = sb.from('orders').update({ status: 'Shipped', updated_at: new Date().toISOString() }).in('status', SGPickup.OPEN);
    q = disp.route_id ? q.eq('route_id', disp.route_id) : q.eq('area_id', disp.area_id).is('route_id', null);
    const { error } = await q;
    if (error) return toast(error.message, 'error');
    toast('Pickup dispatch ho gaya 🚀', 'success'); loadPlanner();
  };
})();
