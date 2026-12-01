(function () {
    // ===== NEST MAP =====
    // A nest can show its cards as a winding road (STANDARD | MAP switch under the header, turned on in the
    // nest's settings). The open tab's cards are the missions, in order: three to a row, the road straight
    // along a row and round in a half-oval to the next. Dividers are purple stops that only mark sections.
    //   - tap a later mission: every mission before it gets done (the road draws on to it)
    //   - tap a done one: it and every mission after go back to undone (the road pulls back)
    //   - a mission with steps (checklist, threshold, counter, choice, list with items) opens a split:
    //     the map parts under it and its steps sit in the gap
    // The map works on the cards themselves, so STANDARD shows the same progress.
    window.GT50 = window.GT50 || {};

    const RS = 19, COLS = 4, CW = 100, RH = 75, SNAP = 25;
    const ROADC = 'var(--color-5)', FILLD = 'var(--color-4)', LATER = 'var(--bg-2)', UNF = '#8a8378';
    const PER = 4, ROWQ = 96, HEADQ = 70, FOOTQ = 44, LROW = 54;
    const TYPES = ['divider', 'list', 'checklist', 'threshold', 'progress', 'radio'];
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    // what the map remembers between draws (the app redraws everything after each change)
    const M = { key: null, trav: null, anim: null, split: null, splitAnim: false, qTrav: null, first: true };

    // ----- the cards as missions -----
    const isDiv = c => c.type === 'divider';
    const title = c => (c.state && (c.state.title || c.state.name)) || 'Untitled';
    const picked = c => { const s = c.state.selectedIndex; return s === undefined ? null : s; };
    function done(c) {
        const d = GT50.getType && GT50.getType(c.type);
        try { return !!(d && d.info(c.state).done); } catch (e) { return false; }
    }
    function setDone(c, on) {
        const t = c.type, s = c.state;
        if (t === 'checklist' || t === 'threshold') (s.items || []).forEach(i => i.completed = on);
        else if (t === 'list') { if ((s.items || []).length) s.items.forEach(i => i.completed = on); else s.completed = on; }
        else if (t === 'progress') s.current = on ? (+s.total || 0) : 0;
        else if (t === 'radio') s.selectedIndex = on ? (picked(c) === null ? 0 : picked(c)) : null;
        else return;
        c.lastUpdated = Date.now();
    }
    // how many sections the rim shows (0 = a plain stop)
    function sections(c) {
        const s = c.state, t = c.type;
        if (t === 'progress') return (+s.total || 0) > 1 ? +s.total : 0;
        if (t === 'checklist' || t === 'threshold' || t === 'radio' || t === 'list') { const k = (s.items || []).length; return k > 1 ? k : 0; }
        return 0;
    }
    const opens = c => !isDiv(c) && (sections(c) > 0 || c.type === 'radio' || c.type === 'threshold');
    // a divider is passed once the card before it is done (so the road runs through it)
    function flow(list) {
        const out = [];
        list.forEach((c, i) => out.push(isDiv(c) ? (i === 0 || out[i - 1]) : done(c)));
        return out;
    }
    function statuses(list) {
        const f = flow(list);
        return list.map((c, i) => f[i] && !isDiv(c) ? 'done' : isDiv(c) ? (f[i] ? 'done' : 'later') : (i === 0 || f[i - 1]) ? 'available' : 'later');
    }

    // ----- drawing a stop -----
    function rim(c, i, r) {
        const st = c.state, t = c.type, n2 = sections(c);
        if (!n2) return '';
        const pk = t === 'radio' ? picked(c) : null;
        const k = t === 'progress' ? Math.min(+st.current || 0, n2) : (st.items || []).filter(x => x.completed).length;
        const need = t === 'threshold' ? Math.max(1, Math.min(+st.number1 || n2, n2)) : n2, full = k >= need;
        const col = j => t === 'radio' ? (j === pk ? 'var(--gold)' : UNF) : t === 'threshold' ? (full && j < need ? 'var(--gold)' : j < k ? FILLD : UNF) : full ? 'var(--gold)' : j < k ? FILLD : UNF;
        const S = r * 1.6, at = f => { const a = -Math.PI / 2 + f * 2 * Math.PI; return [S * Math.cos(a), S * Math.sin(a)]; };
        const wedge = (f0, f1) => { const p = [[0, 0], at(f0)]; for (let q = Math.ceil(f0 * 48 + 1e-9); q / 48 < f1 - 1e-9; q++) p.push(at(q / 48)); p.push(at(f1)); return p.map(v => v.map(x => x.toFixed(2)).join(' ')).join(' L '); };
        const cid = 'jjnm-rc' + i;
        return `<clipPath id="${cid}"><circle r="${r - 1.5}"/></clipPath><g clip-path="url(#${cid})">
            ${Array.from({ length: n2 }, (_, j) => `<path d="M ${wedge(j / n2, (j + 1) / n2)} Z" fill="${col(j)}"/>`).join('')}
            ${n2 <= 30 ? Array.from({ length: n2 }, (_, j) => { const [x, y] = at(j / n2); return `<line x2="${x.toFixed(2)}" y2="${y.toFixed(2)}" stroke="#000" stroke-width="1.6"/>`; }).join('') : ''}</g>`;
    }
    // a name in up to three lines, broken between words (a word too long for a line is split), the last line cut with …
    function wrap(s, max, rows) {
        const words = String(s).split(/\s+/).filter(Boolean).flatMap(w => w.length > max ? (w.match(new RegExp('.{1,' + (max - 1) + '}', 'g')) || [w]).map((p, i, a) => i < a.length - 1 ? p + '-' : p) : [w]);
        const out = [];
        words.forEach(w => { const l = out[out.length - 1]; if (l !== undefined && (l + ' ' + w).length <= max) out[out.length - 1] = l + ' ' + w; else out.push(w); });
        if (out.length > rows) { out.length = rows; out[rows - 1] = out[rows - 1].slice(0, max - 1).replace(/\s+$/, '') + '…'; }
        return out;
    }
    const TICKP = 'M -7 0.5 l 4.5 4.5 l 9.5 -9.5';
    function stop(c, i, st) {
        const r = RS, dn = st === 'done', div = isDiv(c), multi = !div && sections(c) > 0;
        const fill = div ? 'var(--color-6)' : dn ? (multi ? 'var(--gold)' : FILLD) : st === 'available' ? '#fff' : LATER;
        const core = multi ? `<circle r="${r * 0.62}" fill="${st === 'available' && !dn ? '#fff' : LATER}" stroke="#000" stroke-width="2"/>` : '';
        const mark = div ? `<text y="5.5" text-anchor="middle" font-size="15" font-weight="900" fill="#fff">${esc((title(c).match(/\d+/) || [])[0] || '')}</text>`
            : dn ? `<path d="${TICKP}" fill="none" stroke="${multi ? 'var(--gold)' : '#fff'}" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>` : '';
        return `<circle r="${r + 4}" fill="#000" opacity=".001"/>
            <circle r="${r}" fill="${multi && !dn ? LATER : fill}" stroke="#000" stroke-width="3"/>
            ${multi ? rim(c, i, r) : ''}${core}${mark}
            <text class="jjnm-lbl" y="${r + 13}" text-anchor="middle" font-size="10" font-weight="800">${wrap(title(c), 15, 3).map((l, k) => `<tspan x="0" dy="${k ? 11 : 0}">${esc(l)}</tspan>`).join('')}</text>`;
    }

    // ----- the road -----
    // rows of 4 then 3, the 3s sitting in the gaps of the 4s; left to right, then back right to left
    const place = i => {
        const p = Math.floor(i / (2 * COLS - 1)), q = i % (2 * COLS - 1);
        return q < COLS ? { x: q * CW, y: 2 * p * RH } : { x: (COLS - 1.5 - (q - COLS)) * CW, y: (2 * p + 1) * RH };
    };
    function roadSeg(a, b) {
        if (Math.abs(a.y - b.y) < 30) return `M ${a.x} ${a.y} L ${b.x} ${b.y}`;
        // the turn at a row's end: one smooth loop out past the end stop
        const right = a.x > (COLS - 1) * CW / 2, ex = right ? Math.max(a.x, b.x) + 42 : Math.min(a.x, b.x) - 42;
        return `M ${a.x} ${a.y} C ${ex} ${a.y}, ${ex} ${b.y}, ${b.x} ${b.y}`;
    }
    let MEAS = null;
    function measure(d) {
        if (!MEAS) { MEAS = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); MEAS.setAttribute('style', 'position:absolute;width:0;height:0;visibility:hidden'); MEAS.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'path')); document.body.appendChild(MEAS); }
        MEAS.firstChild.setAttribute('d', d); return MEAS.firstChild.getTotalLength() || 1;
    }
    function snap(list) {
        const st = statuses(list);
        M.anim = { trav: M.trav || new Set(), st: st.slice(), body: list.map((c, i) => stop(c, i, st[i])) };
    }

    // ----- the split: a mission's steps in the gap -----
    const tick = px => `<svg viewBox="0 0 24 24" width="${px}" height="${px}"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    function splitH(c) {
        const k = (c.state.items || []).length;
        if (c.type === 'progress') return 236;
        if (c.type === 'radio') return HEADQ + k * LROW + FOOTQ + 6;
        if (c.type === 'threshold' || c.state.anyOrder) return HEADQ + Math.ceil(k / PER) * ROWQ + 60 + FOOTQ;
        return HEADQ + Math.ceil(k / PER) * ROWQ + FOOTQ;
    }
    function panel(c, Wd, num) {
        const s = c.state, t = c.type, dn = done(c);
        const items = s.items || [], got = items.filter(x => x.completed).length;
        const need = t === 'threshold' ? Math.max(1, Math.min(+s.number1 || items.length, items.length)) : items.length;
        const kind = t === 'progress' ? 'COUNT TO ' + (+s.total || 0) : t === 'radio' ? 'PICK ONE OF ' + items.length : t === 'threshold' ? 'ANY ' + need + ' OF ' + items.length : items.length + ' STEPS';
        const sub = t === 'progress' ? `${Math.min(+s.current || 0, +s.total || 0)} of ${+s.total || 0}` : t === 'radio' ? (picked(c) === null ? 'Not decided yet' : 'Picked: ' + ((items[picked(c)] || {}).text || '')) : t === 'threshold' ? `${Math.min(got, need)} of ${need} needed` : `${got} of ${items.length} steps`;
        const head = `<div class="qhead"><span>MISSION ${num} · ${kind}</span><b>${esc(title(c))}</b><em>${esc(sub)}</em></div>`;
        const btn = `<div class="qbtn" data-close>DONE</div>`;
        if (t === 'progress') {
            const tot = +s.total || 0, k = Math.min(+s.current || 0, tot), w = Wd - 120;
            const marks = tot > 0 && tot <= 30 ? Array.from({ length: tot + 1 }, (_, i) => `<i style="left:${(i / tot) * 100}%"></i>`).join('') : '';
            return `<div class="qwrap">${head}<div class="qprog"><div class="qpm" data-pm="-1"><svg viewBox="0 0 24 24" width="20" height="20"><path d="M5 12h14" stroke="currentColor" stroke-width="3.6" stroke-linecap="round"/></svg></div>
                <div class="qtrack" style="width:${w}px"><b style="width:${tot ? (k / tot) * 100 : 0}%"></b>${marks}<span>${k} / ${tot}</span></div>
                <div class="qpm" data-pm="1"><svg viewBox="0 0 24 24" width="20" height="20"><path d="M5 12h14M12 5v14" stroke="currentColor" stroke-width="3.6" stroke-linecap="round"/></svg></div></div>${btn}</div>`;
        }
        if (t === 'radio') {
            const pk = picked(c);
            return `<div class="qwrap">${head}<div class="qlist">${items.map((o, i) => `<div class="qitem ${pk === i ? 'done' : pk !== null ? 'dead' : ''}" data-op="${i}">
                <div class="qrad">${pk === i ? tick(16) : ''}</div><b>${esc(o.text || 'Option ' + (i + 1))}</b></div>`).join('')}</div>${btn}</div>`;
        }
        const x0 = 46, x1 = Wd - 46, gapX = (x1 - x0) / (PER - 1);
        // steps that can be done in any order (and a threshold's) stand apart, no trail joins them
        if (t === 'threshold' || s.anyOrder) {
            const rows = Math.ceil(items.length / PER);
            const at = items.map((_, k) => { const r = Math.floor(k / PER), inRow = Math.min(PER, items.length - r * PER), c0 = k % PER, span = (x1 - x0) * (inRow - 1) / (PER - 1);
                return { x: inRow > 1 ? Wd / 2 - span / 2 + c0 * span / (inRow - 1) : Wd / 2, y: HEADQ + 30 + r * ROWQ }; });
            return `<div class="qwrap">${head}${at.map((p, k) => `<div class="qstep opt ${items[k].completed ? 'done' : ''}" data-k="${k}" style="left:${p.x}px;top:${p.y}px">
                <div class="qdot">${items[k].completed ? tick(20) : ''}</div><div class="qlbl">${esc(items[k].text)}</div></div>`).join('')}
                <div class="qgate ${dn ? 'done' : ''}" style="top:${HEADQ + 30 + rows * ROWQ - 14}px">${t === 'threshold' ? `${Math.min(got, need)} of ${need} needed` : `${got} of ${items.length} done · any order`}</div>${btn}</div>`;
        }
        // steps in order: a winding trail; each stretch between two done steps is road that draws on
        const Pp = items.map((_, k) => ({ k, r: Math.floor(k / PER), c: k % PER }))
            .map(p => ({ ...p, x: p.r % 2 ? x1 - p.c * gapX : x0 + p.c * gapX, y: HEADQ + 26 + p.r * ROWQ + (p.c % 2 ? 10 : -10) }));
        const seg = Pp.slice(1).map((p, i) => { const a = Pp[i];
            const cc = a.r === p.r ? (() => { const q2 = (p.x - a.x) / 2; return `C ${a.x + q2} ${a.y}, ${p.x - q2} ${p.y}, ${p.x} ${p.y}`; })()
                : (() => { const out = (a.x > Wd / 2 ? 1 : -1) * 40; return `C ${a.x + out} ${a.y}, ${p.x + out} ${p.y}, ${p.x} ${p.y}`; })();
            return { i, d: `M ${a.x} ${a.y} ${cc}`, on: !!(items[i].completed && items[i + 1].completed), key: i };
        });
        const was = M.qTrav && M.qTrav.c === c ? M.qTrav.on : null;
        const grow = was ? seg.filter(x => x.on && !was.has(x.key)) : [], shrink = was ? seg.filter(x => !x.on && was.has(x.key)).reverse() : [];
        let tt = 0; const tim = new Map(), arrive = new Map();
        grow.forEach(x => { const dd = measure(x.d) / 0.5; tim.set(x, ['jjnmDraw', tt, dd]); tt += dd; arrive.set(x.i + 1, tt); });
        shrink.forEach(x => { const dd = measure(x.d) / 0.5; tim.set(x, ['jjnmUndraw', tt, dd]); tt += dd; });
        M.qTrav = { c, on: new Set(seg.filter(x => x.on).map(x => x.key)) };
        const roads = seg.map(x => `<path d="${x.d}" class="qroad"/>` + (x.on || tim.has(x) ? `<path d="${x.d}" pathLength="1" fill="none" stroke="${ROADC}" stroke-width="6" stroke-linecap="round" style="stroke-dasharray:1 2;${tim.has(x) ? `animation:${tim.get(x)[0]} ${tim.get(x)[2]}ms linear ${tim.get(x)[1]}ms both` : ''}"/>` : '')).join('');
        const first = items.findIndex(x => !x.completed);
        return `<div class="qwrap">${head}<svg class="qsvg" width="${Wd}" height="${splitH(c)}">${roads}</svg>
            ${Pp.map(p => `<div class="qstep ${items[p.k].completed ? 'done' : p.k === first ? 'now' : ''}" data-k="${p.k}" style="left:${p.x}px;top:${p.y}px">
                <div class="qdot" ${arrive.has(p.k) ? `style="animation:jjnmPop 220ms ease ${arrive.get(p.k)}ms backwards"` : ''}>${items[p.k].completed ? tick(20) : ''}</div><div class="qlbl">${esc(items[p.k].text)}</div></div>`).join('')}
            ${btn}</div>`;
    }

    // ----- styles -----
    function css() {
        if (document.getElementById('jjnm-css')) return;
        const st = document.createElement('style'); st.id = 'jjnm-css';
        st.textContent = `
            @keyframes jjnmDraw { from { stroke-dasharray: 0 2; } to { stroke-dasharray: 1 2; } }
            @keyframes jjnmUndraw { from { stroke-dasharray: 1 2; } to { stroke-dasharray: 0 2; } }
            @keyframes jjnmPop { from { background: var(--bg-2); color: var(--color-9); } }
            @keyframes jjnmFade { from { opacity: 1; } to { opacity: 0; } }
            @keyframes jjnmSD { from { stroke-dasharray: 0 var(--g); } }
            @keyframes jjnmSU { to { stroke-dasharray: 0 var(--g); } }
            .jjnm { position: relative; width: 100%; user-select: none; -webkit-user-select: none; -webkit-tap-highlight-color: transparent; }
            .jjnm svg.jjnm-road { display: block; }
            .jjnm-lbl { fill: #fff; paint-order: stroke; stroke: rgba(0,0,0,.55); stroke-width: 3px; stroke-linejoin: round; }
            .jjnm-empty { padding: 24px 12px; background: var(--bg-3); border: var(--border-width) solid var(--border-color); border-radius: var(--card-radius); text-align: center; color: var(--color-9); font-size: 13px; font-weight: 700; letter-spacing: 1px; }
            .jjnm .half { position: absolute; left: 0; right: 0; overflow: hidden; }
            .jjnm .half.top { top: 0; }
            .jjnm .half .shift { position: absolute; left: 0; right: 0; }
            .jjnm .half::after { content: ''; position: absolute; inset: 0; background: rgba(0,0,0,0); transition: background .3s; }
            .jjnm.open .half::after { background: rgba(0,0,0,.55); }
            .jjnm .half.bot { transition: transform .32s cubic-bezier(.3,.8,.3,1); }
            .jjnm.open .half.bot { transform: translateY(var(--hs)); }
            .jjnm .gap { position: absolute; left: 0; right: 0; height: 0; overflow: hidden; background: var(--bg-3); border-top: var(--border-width) solid #000; border-bottom: var(--border-width) solid #000; box-shadow: inset 0 8px 10px -6px rgba(0,0,0,.5), inset 0 -8px 10px -6px rgba(0,0,0,.5); transition: height .32s cubic-bezier(.3,.8,.3,1); z-index: 2; }
            .jjnm.open .gap { height: var(--hs); }
            .jjnm .qwrap { position: relative; height: var(--hs); }
            .jjnm .qhead { padding: 8px 10px 0; text-align: center; color: #fff; }
            .jjnm .qhead span { display: block; font-size: 9px; font-weight: 900; letter-spacing: .1em; color: var(--gold); }
            .jjnm .qhead b { display: block; font-size: 15px; font-style: italic; }
            .jjnm .qhead em { display: block; font-style: normal; font-size: 10px; opacity: .8; }
            .jjnm .qsvg { position: absolute; top: 0; left: 0; }
            .jjnm .qroad { fill: none; stroke: rgba(255,255,255,.35); stroke-width: 6; stroke-linecap: round; stroke-dasharray: 1 11; }
            .jjnm .qstep { position: absolute; width: 74px; margin-left: -37px; margin-top: -18px; display: flex; flex-direction: column; align-items: center; cursor: pointer; }
            .jjnm .qdot { width: 36px; height: 36px; box-sizing: border-box; border-radius: 50%; border: var(--border-width) solid #000; background: var(--bg-2); color: var(--color-9); display: flex; align-items: center; justify-content: center; font-weight: 900; font-size: 14px; box-shadow: 0 2px 5px rgba(0,0,0,.4); }
            .jjnm .qstep.done .qdot { background: var(--color-4); color: #fff; }
            .jjnm .qstep.now .qdot { background: #fff; color: #000; box-shadow: 0 0 0 3px var(--gold); }
            .jjnm .qstep.opt .qdot { border-radius: 9px; }
            .jjnm .qlbl { margin-top: 4px; text-align: center; font-size: 9.5px; font-weight: 700; line-height: 1.15; color: #fff; }
            .jjnm .qgate { position: absolute; left: 0; right: 0; text-align: center; font-size: 11px; font-weight: 800; color: #fff; }
            .jjnm .qgate.done { color: var(--gold); }
            .jjnm .qbtn { position: absolute; left: 4px; right: 4px; bottom: 4px; height: 32px; display: flex; align-items: center; justify-content: center; background: var(--color-4); color: #fff; font-weight: 800; font-size: 13px; border: var(--border-width) solid #000; border-radius: var(--card-radius); cursor: pointer; }
            .jjnm .qprog { position: absolute; left: 0; right: 0; top: 96px; display: flex; align-items: center; justify-content: center; gap: 8px; }
            .jjnm .qpm { width: 44px; height: 44px; box-sizing: border-box; border: var(--border-width) solid #000; border-radius: var(--card-radius); background: var(--bg-2); color: #fff; display: flex; align-items: center; justify-content: center; cursor: pointer; }
            .jjnm .qtrack { position: relative; height: 36px; box-sizing: border-box; border: var(--border-width) solid #000; border-radius: var(--card-radius); background: var(--color-9); overflow: hidden; }
            .jjnm .qtrack b { position: absolute; inset: 0 auto 0 0; background: var(--color-4); transition: width .25s; }
            .jjnm .qtrack i { position: absolute; top: 0; bottom: 0; width: 2px; margin-left: -1px; background: rgba(0,0,0,.35); }
            .jjnm .qtrack span { position: relative; display: flex; height: 100%; align-items: center; justify-content: center; color: #fff; font-weight: 900; font-size: 15px; text-shadow: 0 1px 2px rgba(0,0,0,.6); }
            .jjnm .qlist { position: absolute; left: 4px; right: 4px; top: 64px; display: flex; flex-direction: column; gap: 6px; }
            .jjnm .qitem { height: 48px; box-sizing: border-box; display: flex; align-items: center; gap: 10px; padding: 0 10px; background: var(--bg-2); border: var(--border-width) solid #000; border-radius: var(--card-radius); cursor: pointer; color: #fff; font-size: 13px; }
            .jjnm .qitem.dead { opacity: .5; }
            .jjnm .qrad { flex: none; width: 30px; height: 30px; box-sizing: border-box; border-radius: 50%; border: var(--border-width) solid #000; background: #fff; color: #000; display: flex; align-items: center; justify-content: center; }
            .jjnm .qitem.done .qrad { background: var(--gold); }
            .jjnm-switch .gt-tab.active::before { background: var(--tab-color); }
            .jjnm-strip { position: fixed; left: 0; right: 0; bottom: 0; height: ${SH}px; box-sizing: border-box; padding-bottom: env(safe-area-inset-bottom); background: var(--bg-3); border-top: var(--border-width) solid #000; box-shadow: 0 -4px 12px rgba(0,0,0,.35); z-index: 50; touch-action: none; }
            .jjnm-strip svg { display: block; }
        `;
        document.head.appendChild(st);
    }

    // ----- the map -----
    // components: the open tab's cards; key: which nest and tab (a new key starts at the next mission);
    // onChange: the app's redraw (it saves too)
    function render(container, components, key, onChange, opts) {
        css();
        if (key !== M.key) { M.key = key; M.trav = null; M.anim = null; M.split = null; M.qTrav = null; M.first = true; }
        const list = components.filter(c => TYPES.includes(c.type));
        if (!list.length) { container.innerHTML = '<div class="jjnm-empty">NO MISSIONS ON THIS TAB</div>'; return; }
        // each card takes the next place on the road; a divider (a new act or chapter) always starts a row at the
        // left, at the bottom of the loop there, so the road runs on empty to get there
        const slot = []; let at0 = 0;
        list.forEach((c, i) => { if (isDiv(c) && i > 0) while (at0 % (2 * COLS - 1) !== 0) at0++; slot.push(at0++); });
        const pos = slot.map(place);
        const roadTo = (j) => { let d = ''; for (let q = slot[j]; q < slot[j + 1]; q++) { const part = roadSeg(place(q), place(q + 1)); d += q === slot[j] ? part : ' ' + part.replace(/^M [^A-Z]*/, ''); } return d; };
        const st = statuses(list), A = M.anim; M.anim = null;
        // the road: travelled (both ends done) is solid blue, the rest dotted; changes draw on at one steady speed
        const f = flow(list);
        const segs = list.slice(1).map((c, j) => ({ i: j + 1, d: roadTo(j), on: !!(f[j] && f[j + 1]) }));
        const grow = A ? segs.filter(g => g.on && !A.trav.has(g.i)) : [], shrink = A ? segs.filter(g => !g.on && A.trav.has(g.i)).reverse() : [];
        const dist = [...grow, ...shrink].reduce((t, g) => t + measure(g.d), 0), v = Math.max(0.55, dist / 2400);
        const tim = new Map(), at = new Map(); let t = 0;
        grow.forEach(g => { const d = measure(g.d) / v; tim.set(g, [t, d]); t += d; at.set(g.i, t); });
        shrink.forEach(g => { const d = measure(g.d) / v; tim.set(g, [t, d]); at.set(g.i, t); t += d; });
        const total = t;
        let lines = '';
        segs.forEach(g => {
            lines += `<path d="${g.d}" fill="none" stroke="${LATER}" stroke-width="9" stroke-linecap="round" stroke-dasharray="1 13"/>`;
            const tm = tim.get(g), anim = tm ? `animation:${g.on ? 'jjnmDraw' : 'jjnmUndraw'} ${tm[1]}ms linear ${tm[0]}ms both` : '';
            if (g.on || tm) lines += `<path d="${g.d}" pathLength="1" fill="none" stroke="${ROADC}" stroke-width="9" stroke-linecap="round" style="stroke-dasharray:1 2;${anim}"/>`;
        });
        M.trav = new Set(segs.filter(g => g.on).map(g => g.i));
        let boxes = '';
        list.forEach((c, i) => {
            let body = stop(c, i, st[i]);
            if (A && A.st[i] !== undefined && A.st[i] !== st[i])
                body += `<g style="pointer-events:none;animation:jjnmFade 260ms ease ${at.has(i) ? at.get(i) : total}ms both">${A.body[i]}</g>`;
            boxes += `<g data-i="${i}" style="cursor:${isDiv(c) ? 'default' : 'pointer'}" transform="translate(${pos[i].x},${pos[i].y})">${body}</g>`;
        });
        // fit the width; the page scrolls up and down
        const vw = container.clientWidth || window.innerWidth, m = RS + 40;
        const bx0 = -m, bx1 = Math.max(...pos.map(q => q.x)) + m, by0 = -RS - 14, by1 = pos[pos.length - 1].y + RS + 54;
        const z = Math.min(1.3, vw / (bx1 - bx0)), VW = vw / z, VH = by1 - by0;
        const ox = (bx0 + bx1) / 2 - VW / 2, oy = by0, H = VH * z;
        const svg = `<svg class="jjnm-road" width="${vw}" height="${H}" viewBox="${ox} ${oy} ${VW} ${VH}">
${lines}${boxes}</svg>`;
        const si = M.split !== null ? list.indexOf(M.split) : -1;
        if (si < 0) M.split = null;
        const num = c => list.filter(x => !isDiv(x)).indexOf(c) + 1;
        if (si >= 0) {
            const c = list[si], HS = splitH(c), sy = Math.round((pos[si].y - oy + RS + 48) * z);
            container.innerHTML = `<div class="jjnm ${M.splitAnim ? '' : 'open'}" style="height:${H + HS}px;--hs:${HS}px">
                <div class="half top" style="height:${sy}px">${svg}</div>
                <div class="half bot" style="top:${sy}px;height:${H - sy}px"><div class="shift" style="top:${-sy}px">${svg}</div></div>
                <div class="gap" style="top:${sy}px">${panel(c, vw, num(c))}</div></div>`;
            if (M.splitAnim) { M.splitAnim = false; const el = container.firstChild; el.offsetHeight; requestAnimationFrame(() => el.classList.add('open')); }
        } else container.innerHTML = `<div class="jjnm" style="height:${H}px">${svg}</div>`;
        const root = container.firstChild;
        if (opts && opts.strip) {
            const segAnim = new Map(); segs.forEach(g => { const tm = tim.get(g); if (tm) segAnim.set(g.i, [tm[0], tm[1], g.on]); });
            strip(container, list, st, f, { seg: segAnim, at, total, old: A ? A.st : null }, i => {
                const y = root.getBoundingClientRect().top + window.scrollY + (pos[i].y - oy) * z;
                window.scrollTo(0, Math.max(0, y - stripMid()));
            });
        }
        // the grid is the page's own background, lined up with the stops, so it runs to the very bottom of the page
        const r0 = root.getBoundingClientRect(), gs = SNAP * z, mod = v => ((v % gs) + gs) % gs;
        const b = document.body.style;
        b.backgroundImage = 'linear-gradient(rgba(255,255,255,.07) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.07) 1px, transparent 1px)';
        b.backgroundSize = gs + 'px ' + gs + 'px';
        b.backgroundPosition = mod(r0.left + window.scrollX - ox * z - 0.5) + 'px ' + mod(r0.top + window.scrollY - oy * z - 0.5) + 'px';

        // opening on the next mission
        if (M.first) {
            M.first = false;
            const k = st.indexOf('available');
            if (k > 0) requestAnimationFrame(() => {
                const y = root.getBoundingClientRect().top + window.scrollY + (pos[k].y - oy) * z;
                window.scrollTo(0, Math.max(0, y - window.innerHeight / 2));
            });
        }

        root.onclick = e => {
            const tg = e.target;
            if (M.split !== null) {
                const c = M.split, s = c.state;
                const ch = fn => {      // a change in the split; a mission that is no longer done takes the ones after it back
                    snap(list); fn(); c.lastUpdated = Date.now();
                    if (!done(c)) list.slice(list.indexOf(c) + 1).forEach(x => setDone(x, false));
                    onChange();
                };
                const k = tg.closest('[data-k]'), pm = tg.closest('[data-pm]'), op = tg.closest('[data-op]');
                if (k) return ch(() => {
                    const i = +k.dataset.k, it = s.items[i];
                    if (c.type === 'threshold' || s.anyOrder) { it.completed = !it.completed; return; }
                    const back = it.completed; s.items.forEach((x, j) => { if (back ? j >= i : j <= i) x.completed = !back; });
                });
                if (pm) return ch(() => { s.current = Math.max(0, Math.min(+s.total || 0, (+s.current || 0) + +pm.dataset.pm)); });
                if (op) return ch(() => { s.selectedIndex = picked(c) === +op.dataset.op ? null : +op.dataset.op; });
                if (tg.closest('[data-close]') || tg.closest('.half')) {
                    root.classList.remove('open');
                    setTimeout(() => { M.split = null; onChange(); }, 320);
                    return;
                }
                return;
            }
            const g = tg.closest('g[data-i]'); if (!g) return;
            const i = +g.dataset.i, c = list[i]; if (isDiv(c)) return;   // dividers only mark sections
            if (opens(c)) {
                if (st[i] !== 'done' && list.slice(0, i).some(x => !isDiv(x) && !done(x))) { snap(list); list.slice(0, i).forEach(x => setDone(x, true)); }
                M.split = c; M.splitAnim = true; M.qTrav = null;
                onChange();
                const gap = container.querySelector('.gap'), hs = splitH(c);
                if (gap) { const y = gap.getBoundingClientRect().top + window.scrollY; window.scrollTo({ top: Math.max(0, y - Math.max(120, (window.innerHeight - hs) / 2)), behavior: 'smooth' }); }
                return;
            }
            snap(list);
            const back = st[i] === 'done';
            list.forEach((x, j) => { if (back ? j >= i : j <= i) setDone(x, !back); });
            onChange();
        };
    }

    // ----- the STANDARD | MAP switch (a second header row) -----
    function renderSwitch(container, nestState, onChange) {
        css();
        const map = nestState.viewMode === 'map';
        const row = document.createElement('div');
        row.className = 'gt-top jjnm-switch';
        row.innerHTML = [['standard', 'STANDARD'], ['map', 'MAP']].map(([id, label]) =>
            `<div class="gt-tab ${(id === 'map') === map ? 'active' : ''}" data-view="${id}" style="--tab-color:var(--color-5)"><span>${label}</span></div>`).join('');
        row.querySelectorAll('[data-view]').forEach(el => el.onclick = () => {
            const to = el.dataset.view === 'map' ? 'map' : 'standard';
            if ((nestState.viewMode || 'standard') === to) return;
            nestState.viewMode = to; M.key = null;
            onChange();
            window.scrollTo(0, 0);
        });
        container.appendChild(row);
    }

    // ----- the mini map: the whole road sideways along the bottom of the window -----
    // one even wave, up and down with a round loop at each end, every stop spaced evenly along it. It shows the
    // same progress as the map (and draws on in step with it); tap or drag along it to go to that stop.
    // A nest setting of its own: it shows in STANDARD as well as MAP.
    const SH = 56;     // the same height as the app's footer
    function stripMid() {
        const t = Math.max(...['frozenHeader', 'frozenTabs'].map(id => { const e = document.getElementById(id); return e ? e.getBoundingClientRect().bottom : 0; }));
        return (t + window.innerHeight - SH) / 2;
    }
    function waveOf(n, W) {
        const pad = 12, H = SH - 3;
        const build = C => { const dx = (W - 2 * pad) / (C - 1), ry = Math.min(dx / 2, (H - 12) / 2 - 2), y1 = 6 + ry, y2 = H - 6 - ry; let d = `M ${pad} ${y1}`;
            for (let k = 0; k < C; k++) { const x = pad + k * dx, down = k % 2 === 0;
                d += ` L ${x} ${down ? y2 : y1}`;
                if (k < C - 1) d += ` A ${dx / 2} ${ry} 0 0 ${down ? 0 : 1} ${x + dx} ${down ? y2 : y1}`; }
            return d; };
        // as many up-and-down runs (7-30px apart) as put the stops about 10px apart
        let C = Math.max(2, Math.ceil((W - 2 * pad) / 30) + 1), best = null;
        for (let c = 2; c <= 80; c++) { const dxc = (W - 2 * pad) / (c - 1); if (dxc > 30) continue; if (dxc < 7) break;
            const score = Math.abs(measure(build(c)) / Math.max(1, n - 1) - 10.5);
            if (best === null || score < best) { best = score; C = c; } }
        const d = build(C), L = measure(d), e = 2, s = Array.from({ length: n }, (_, i) => n > 1 ? e + i * (L - 2 * e) / (n - 1) : L / 2);
        const pt = s.map(v => { const p = MEAS.firstChild.getPointAtLength(v); return { x: p.x, y: p.y }; });
        return { d, L, s, pt };
    }
    function strip(container, list, st, f, an, jump) {
        const W = window.innerWidth, wave = waveOf(list.length, W);
        let road = `<path d="${wave.d}" fill="none" stroke="rgba(255,255,255,.28)" stroke-width="2" stroke-linecap="round" stroke-dasharray="0.5 3.5"/>`, dots = '';
        list.forEach((c, i) => { if (!i) return; const on = f[i - 1] && f[i], a = an && an.seg.get(i);
            if (!(on || a)) return;
            const s0 = wave.s[i - 1], len = wave.s[i] - s0;
            road += `<path d="${wave.d}" fill="none" stroke="${ROADC}" stroke-width="2.6" stroke-linecap="round" style="--g:${2 * wave.L}px;stroke-dasharray:${len}px ${2 * wave.L}px;stroke-dashoffset:${-s0}px;${a ? `animation:${a[2] ? 'jjnmSD' : 'jjnmSU'} ${a[1]}ms linear ${a[0]}ms both` : ''}"/>`; });
        list.forEach((c, i) => { const q = wave.pt[i];
            if (isDiv(c)) { dots += `<circle cx="${q.x}" cy="${q.y}" r="5" fill="var(--color-6)" stroke="#000" stroke-width="1.2"/><text x="${q.x}" y="${q.y + 2.3}" text-anchor="middle" font-size="6.5" font-weight="900" fill="#fff">${esc((title(c).match(/\d+/) || [])[0] || '')}</text>`; return; }
            const dot = (k, extra) => { const fill = k === 'done' ? (sections(c) ? 'var(--gold)' : FILLD) : k === 'available' ? '#fff' : LATER;
                return `<circle cx="${q.x}" cy="${q.y}" r="${k === 'available' ? 3.8 : 3.3}" fill="${fill}" stroke="${k === 'available' ? 'var(--gold)' : '#000'}" stroke-width="${k === 'available' ? 1.6 : 1}" ${extra || ''}/>`; };
            dots += dot(st[i]);
            // a mission with steps (threshold, checklist, counter…) shows how far along it is as a pie
            const n2 = sections(c);
            if (n2 && st[i] !== 'done') {
                const t2 = c.type, s2 = c.state, k = t2 === 'progress' ? Math.min(+s2.current || 0, n2) : t2 === 'radio' ? 0 : (s2.items || []).filter(x => x.completed).length;
                const need = t2 === 'threshold' ? Math.max(1, Math.min(+s2.number1 || n2, n2)) : n2, fr = Math.min(1, k / need);
                if (fr > 0) { const R = 2.6, a = -Math.PI / 2 + fr * 2 * Math.PI;
                    dots += fr >= 1 ? `<circle cx="${q.x}" cy="${q.y}" r="${R}" fill="${FILLD}"/>`
                        : `<path d="M ${q.x} ${q.y} L ${q.x} ${q.y - R} A ${R} ${R} 0 ${fr > 0.5 ? 1 : 0} 1 ${(q.x + R * Math.cos(a)).toFixed(2)} ${(q.y + R * Math.sin(a)).toFixed(2)} Z" fill="${FILLD}"/>`; }
            }
            // a stop that changed keeps its old look until the road reaches it
            if (an && an.old && an.old[i] !== undefined && an.old[i] !== st[i]) dots += dot(an.old[i], `style="pointer-events:none;animation:jjnmFade 260ms ease ${an.at.has(i) ? an.at.get(i) : an.total}ms both"`); });
        const el = document.createElement('div');
        el.className = 'jjnm-strip';
        el.innerHTML = `<svg width="${W}" height="${SH - 3}">${road}${dots}</svg>`;
        const foot = document.getElementById('frozenFooter'), fh = foot && foot.offsetHeight ? Math.max(0, window.innerHeight - foot.getBoundingClientRect().top) : 0;
        el.style.bottom = fh + 'px';
        container.appendChild(el);
        const sp = document.createElement('div'); sp.style.height = (SH + 8) + 'px'; container.appendChild(sp);
        // tap or drag: go to the stop nearest the finger
        const go = (x, y) => { const box = el.getBoundingClientRect();
            let best = 0, bd = 1e9; wave.pt.forEach((q, i) => { const dd = (q.x - x) ** 2 + ((q.y - (y - box.top)) / 3) ** 2; if (dd < bd) { bd = dd; best = i; } });
            jump(best); };
        el.onpointerdown = e => { el.setPointerCapture(e.pointerId); go(e.clientX, e.clientY);
            el.onpointermove = ev => go(ev.clientX, ev.clientY); el.onpointerup = el.onpointercancel = () => { el.onpointermove = null; }; };
    }
    // in STANDARD: the same strip over the cards; tapping scrolls to that card
    function renderStrip(container, components) {
        css();
        const list = components.filter(c => TYPES.includes(c.type));
        if (list.length < 2) return;
        strip(container, list, statuses(list), flow(list), null, i => {
            const k = components.indexOf(list[i]), el = container.querySelector(`[data-component-index="${k}"]`);
            if (el) window.scrollTo(0, Math.max(0, el.getBoundingClientRect().top + window.scrollY + el.offsetHeight / 2 - stripMid()));
        });
    }

    // the app calls this before every draw; the map puts the grid back when it draws
    function off() { const b = document.body.style; b.backgroundImage = b.backgroundSize = b.backgroundPosition = ''; }

    window.GT50.NestMap = { render, renderSwitch, renderStrip, off };
})();
