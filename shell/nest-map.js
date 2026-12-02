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
    const M = { sKey: null, sPrev: null, free: false, lk: [], key: null, trav: null, anim: null, split: null, splitAnim: false, qTrav: null, first: true };

    // ----- the cards as missions -----
    const isDiv = c => c.type === 'divider';
    const title = c => (c.state && (c.state.title || c.state.name)) || 'Untitled';
    const picked = c => { const s = c.state.selectedIndex; return s === undefined ? null : s; };
    function done(c) {
        if (c.type === 'tierstep') return (+c._t.card.state.current || 0) >= c._t.cum;
        if (c.type === 'itemstep') return !!((c._it.card.state.items || [])[c._it.k] || {}).completed;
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
            @keyframes jjnmIn { from { opacity: 0; } to { opacity: 1; } }
            @keyframes jjnmRing { from { stroke-dasharray: 0 2; } to { stroke-dasharray: 1.1 2; } }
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
            .jjnm-strip { transition: transform 260ms ease, height 0s; }
            .jjnm-strip circle[stroke="#000"] { stroke: none; }     /* mini map nodes: flat fills, no borders */
            .jjnm-strip.big { z-index: 1101; background: none; border-top: 0; box-shadow: none; }
            .jjnm-strip .bgl { position: absolute; inset: 0; background: var(--bg-3); border-top: var(--border-width) solid #000; box-shadow: 0 -4px 12px rgba(0,0,0,.35); will-change: transform; }
            .jjnm-strip .grab { height: 22px; display: flex; align-items: center; justify-content: center; cursor: pointer; }
            .jjnm-strip .grab::before { content: ''; width: 44px; height: 5px; border-radius: 3px; background: rgba(255,255,255,.35); }
            .jjnm-shade { position: fixed; left: 0; right: 0; top: 0; z-index: 1100; background: rgba(0,0,0,.45); transition: opacity 500ms ease-in-out; }
            .jjnm-shade.in { animation: jjnmIn 480ms ease-in-out both; }
            .jjnm-shade.out { opacity: 0; }
            .jjnm-ask { position: fixed; left: 0; right: 0; height: ${SH}px; z-index: 50; display: flex; align-items: center; justify-content: center; background: var(--bg-3); border-top: var(--border-width) solid #000; box-shadow: 0 -4px 12px rgba(0,0,0,.35); font-size: 13px; font-weight: 900; letter-spacing: 1px; color: var(--color-10); cursor: pointer; }
            .jjnm-opts { position: fixed; left: 0; right: 0; bottom: 0; z-index: 1001; box-sizing: border-box; padding: 4px 5px calc(5px + env(safe-area-inset-bottom)); background: var(--bg-1, #111); border-top: var(--border-width) solid #000; display: flex; flex-direction: column; gap: 5px; }
            .jjnm-opts .hint { font-size: 10.5px; font-weight: 800; color: var(--color-10); text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
            .jjnm-opts .row { display: flex; gap: 5px; flex: 1; }
            .jjnm-opts .row:empty { display: none; }
            .jjnm-opts .t { flex: 1; display: flex; align-items: center; justify-content: center; text-align: center; line-height: 1.05; font-size: 11px; font-weight: 900; letter-spacing: .5px; background: #fff; color: #000; border: var(--border-width) solid #000; border-radius: 6px; cursor: pointer; }
            .jjnm-opts .t.on { background: var(--color-5); color: #fff; }
            .jjnm-opts .t.off { background: #6b7280; color: #9aa3ae; cursor: default; }
            .jjnm-opts .t.done { background: var(--color-4); color: #fff; }
            .jjnm-conn { position: fixed; left: 0; right: 0; z-index: 51; background: var(--bg-3); border-top: var(--border-width) solid #000; padding: 6px 8px; box-sizing: border-box; }
            .jjnm-conn.off { background: none; border: 0; left: auto; padding: 0 8px 8px; }
            .jjnm-conn .hint { font-size: 11px; font-weight: 700; color: var(--color-10); text-align: center; margin-bottom: 6px; }
            .jjnm-conn .row { display: flex; gap: 5px; }
            .jjnm-conn .pill { flex: 1; text-align: center; padding: 8px 6px; font-size: 11px; font-weight: 900; letter-spacing: .5px; background: #fff; color: #000; border: var(--border-width) solid #000; border-radius: 6px; cursor: pointer; white-space: nowrap; }
            .jjnm-conn .pill.on { background: var(--color-5); color: #fff; }
            .jjnm-conn .pill.done { background: var(--color-4); color: #fff; }
            .jjnm-conn.off .pill { padding: 8px 14px; box-shadow: 0 2px 8px rgba(0,0,0,.4); }
            .jjnm-cover { position: absolute; inset: 0 0 var(--margin, 6px) 0; z-index: 5; border-radius: var(--card-radius); cursor: pointer; background: rgba(0,0,0,.18); }
            .jjnm-cover.in { box-shadow: inset 0 0 0 3px var(--gc); background: none; opacity: .55; }
            .jjnm-cover.cur { opacity: 1; box-shadow: inset 0 0 0 4px var(--gc); }
            .jjnm-cover .badge { position: absolute; left: 4px; top: 50%; transform: translateY(-50%); min-width: 22px; height: 22px; border-radius: 11px; background: var(--gc); color: #000; font: 900 12px/22px sans-serif; text-align: center; border: 2px solid #000; }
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
        if (opts && opts.strip) mini(container, components, key, opts.free, (c, mid) => {
            const k = list.indexOf(c); if (k < 0) return;
            const y = root.getBoundingClientRect().top + window.scrollY + (pos[k].y - oy) * z;
            window.scrollTo(0, Math.max(0, y - mid)); });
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
    // A nest setting of its own: it shows in STANDARD as well as MAP. The first tab is one even wave; the other
    // tabs are free: missions that belong together (a tier card's tiers, or cards marked to group) gather into
    // clusters laid out by the cluster patterns, the rest stand alone in little columns.
    const SH = 56;     // the same height as the app's footer
    const ringW = r => +Math.max(2.2, r * .1).toFixed(2);     // rings: thicker the bigger they are
    // which cards join the card before them: the first tab is one road; on the others a card stands alone unless
    // marked to follow the card before it (mapLink)
    const links = (list, free) => list.map((c, i) => i > 0 && (!free || (!!c.state.mapLink && !isDiv(c) && !isDiv(list[i - 1]))));
    function sFlow(list, lk) { const out = []; list.forEach((c, i) => out.push(isDiv(c) ? (!lk[i] || out[i - 1]) : done(c))); return out; }
    function sStatuses(list, lk, free) {
        const f = sFlow(list, lk), lone = i => free && !lk[i] && !lk[i + 1];
        return list.map((c, i) => f[i] && !isDiv(c) ? 'done' : isDiv(c) ? (f[i] ? 'done' : 'later') : lone(i) ? 'later' : (!lk[i] || f[i - 1]) ? 'available' : 'later');
    }
    // a tier card (Challenges) becomes a cluster: the card in the middle, a stop for each tier round it, in order
    // (copies only: the card itself is never changed)
    function expandTiers(cards) {
        const out = [];
        cards.forEach((c, n) => { if (c.type !== 'tier') { out.push(c); return; }
            const g = 'tier:' + (c.id || n);
            out.push({ ...c, state: { ...c.state, mapGroup: g, mapHub: true }, _orig: c });
            let cum = 0;
            (c.state.tiers || []).forEach((t, k) => { cum += parseInt(t.amount) || 0;
                out.push({ id: (c.id || '') + ':t' + k, type: 'tierstep', _t: { card: c, cum }, _orig: c,
                    state: { title: t.name || 'Tier ' + (k + 1), mapGroup: g, mapLink: k > 0 } }); }); });
        return out;
    }
    // a list or checklist with items, connected on its own (a group of just that card): its items gather round it
    // as a cluster, in order or any order as the group was set (copies only, like the tiers)
    function expandItems(cards) {
        const n = new Map(); cards.forEach(c => { const g = c.state.mapGroup; if (g) n.set(g, (n.get(g) || 0) + 1); });
        const out = [];
        cards.forEach(c => { const g = c.state.mapGroup, items = c.state.items || [];
            if (!g || n.get(g) !== 1 || !['list', 'checklist', 'threshold'].includes(c.type) || items.length < 2) { out.push(c); return; }
            out.push({ ...c, state: { ...c.state, mapHub: true, mapLink: undefined }, _orig: c });
            items.forEach((it, k) => out.push({ id: (c.id || '') + ':i' + k, type: 'itemstep', _it: { card: c, k }, _orig: c,
                state: { title: it.text || it.name || 'Item ' + (k + 1), mapGroup: g, mapLink: !c.state.mapAny && k > 0 } })); });
        return out;
    }
    // the free tabs' layout: units placed on a grid of COLS, clusters round a centre by the patterns
    let COLS_F = 4;
    const PAT = (n, path) => { const S = 70, TAU = 2 * Math.PI, UP = -Math.PI / 2, P = (r, a) => [r * S * Math.cos(a), r * S * Math.sin(a)];
        if (n === 1) return [P(1.25, Math.PI / 2)];
        if (n <= 8) { const r = Math.max(1.25, n * 1.12 / TAU); return Array.from({ length: n }, (_, k) => P(r, UP + k * TAU / n)); }
        if (path) { const out = [], b = 1.1 / TAU; let th = 0; for (let k = 0; k < n; k++) { const r = 0.95 + b * th; out.push(P(r, th + UP)); th += 1.12 / Math.hypot(r, b); } return out; }
        const ga = Math.PI * (3 - Math.sqrt(5)), pts = Array.from({ length: n }, (_, k) => P(0.67 * Math.sqrt(k + 2.2), k * ga + UP));
        let d = 1e9; const all = [[0, 0], ...pts]; all.forEach((a, i) => all.forEach((c, j) => { if (j > i) d = Math.min(d, Math.hypot(a[0] - c[0], a[1] - c[1])); }));
        const k = d < 1.02 * S ? 1.02 * S / d : 1; return pts.map(q => [q[0] * k, q[1] * k]); };
    function freeLayout(list) {
        const GW = COLS_F, RH2 = 95;
        const units = [];
        for (let i = 0; i < list.length;) {
            const c = list[i];
            if (isDiv(c)) { units.push({ t: 'div', i }); i++; continue; }
            const gname = c.state.mapGroup;
            if (gname) { const idx = [i]; let j = i + 1; while (j < list.length && list[j].state.mapGroup === gname) idx.push(j++);
                // a group of just one card is just a single stop
                // a path: its cards are stops along a road of their own, not a cluster
                if (idx.length > 1 && idx.some(k => list[k].state.mapPath)) { units.push({ t: 'path', idx }); i = j; continue; }
                if (idx.length > 1) { units.push({ t: 'grp', name: gname, idx, ordered: idx.slice(1).every(k => M.lk[k]) }); i = j; continue; } }
            units.push({ t: 'one', i }); i++;
        }
        const pos = new Array(list.length), hubs = [], segs = [], groups = [], order = [];
        let rows = [], base = 0;
        const row = r => { while (rows.length <= r) rows.push(new Array(GW).fill(false)); return rows[r]; };
        const fits = (r, c, w, h) => { for (let a = 0; a < h; a++) for (let b = 0; b < w; b++) if (c + b >= GW || row(r + a)[c + b]) return false; return true; };
        const take = (w, h) => { for (let r = 0; ; r++) for (let c = 0; c + w <= GW; c++) if (fits(r, c, w, h)) {
            for (let a = 0; a < h; a++) for (let b = 0; b < w; b++) row(r + a)[c + b] = true; return [r, c]; } };
        const secs = []; let cur = [];
        units.forEach(u => { if (u.t === 'div') { if (cur.length) secs.push(cur); cur = [u]; } else cur.push(u); });
        if (cur.length) secs.push(cur);
        secs.forEach(sec => {
            base += rows.length; rows = [];
            sec.filter(u => u.t === 'div').forEach(u => { row(0)[0] = true; pos[u.i] = { x: 0, y: base * RH2 }; order.push({ t: 'div', i: u.i }); });
            sec.filter(u => u.t === 'grp' || u.t === 'path').forEach(u => {
                if (u.t === 'path') { u.idx.forEach(i => { pos[i] = { x: 0, y: base * RH2 }; }); order.push({ t: 'path', idx: u.idx }); return; }
                // a group led by a card of its own (mapHub, like a region) has that card in the middle
                const own = list[u.idx[0]].state.mapHub, mem = own ? u.idx.slice(1) : u.idx, n = mem.length;
                u.ordered = n > 1 && mem.slice(1).every(k => M.lk[k]);
                // where the members go round the middle: 1 below it; 2 a triangle with the middle at the top;
                // 3 a triangle round the middle; more in rings (8 on the first, more on each ring out)
                // the patterns: 1 just below the middle; up to 8 one even ring; past 8 a path winds out in one smooth
                // spiral (the same gap between turns all the way), and any order fills a sunflower (no spokes: they'd cross stops)
                const spots = PAT(n, u.ordered), R = Math.hypot(...spots[0]), spiral = u.ordered && n > 8;
                const ext = Math.max(...spots.map(p => Math.abs(p[0]))), top = Math.min(0, ...spots.map(p => p[1])), bot = Math.max(...spots.map(p => p[1]));
                const w = Math.min(GW, Math.ceil((2 * ext + 90) / CW)), h = Math.ceil((bot - top + 80) / RH2);
                const [r, c] = take(w, h), cx = (c + (w - 1) / 2) * CW, cy = (base + r) * RH2 - top + 10;
                const hub = { x: cx, y: cy, name: u.name, idx: mem, ordered: u.ordered, own: own ? u.idx[0] : null, gi: groups.length };
                order.push({ t: 'grp', gi: groups.length });
                groups.push(hub);
                if (own) pos[u.idx[0]] = { x: cx, y: cy }; else hubs.push(hub);
                mem.forEach((i, q) => { pos[i] = { x: cx + spots[q][0], y: cy + spots[q][1] }; });
                const arc = (a, b) => { const r = spiral ? (Math.hypot(a.x - cx, a.y - cy) + Math.hypot(b.x - cx, b.y - cy)) / 2 : R;
                    return `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} A ${r.toFixed(1)} ${r.toFixed(1)} 0 0 1 ${b.x.toFixed(1)} ${b.y.toFixed(1)}`; };
                const spoke = (a, b) => `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} L ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
                if (u.ordered && n > 1) {
                    const first = mem[0], last = mem[n - 1];
                    mem.slice(1).forEach((i, q) => { const p0 = mem[q]; segs.push({ gi: groups.length - 1, key: i, i, d: arc(pos[p0], pos[i]), pa: pos[p0], pb: pos[i], onf: f => f[p0] && f[i] }); });
                    if (!spiral) segs.push({ gi: groups.length - 1, key: 'c' + first, i: first, d: arc(pos[last], pos[first]), pa: pos[last], pb: pos[first], onf: f => mem.every(k => f[k]) });
                } else if (n <= 8) mem.forEach(i => segs.push({ gi: groups.length - 1, key: 's' + i, i, d: spoke(hub, pos[i]), pa: hub, pb: pos[i], onf: f => f[i] }));
            });

            const ones = sec.filter(u => u.t === 'one').map(u => u.i); if (ones.length) order.push({ t: 'ones', idx: ones });
            sec.filter(u => u.t === 'one').forEach(u => { const [r, c] = take(1, 1); pos[u.i] = { x: c * CW, y: (base + r) * RH2 }; });
        });
        const xs = pos.map(p => p.x).concat(hubs.map(h => h.x)), ys = pos.map(p => p.y).concat(hubs.map(h => h.y));
        const x0 = Math.min(-CW / 2, Math.min(...xs) - 50), x1 = Math.max((GW - 1) * CW + CW / 2, Math.max(...xs) + 50);
        const y0 = Math.min(...ys) - RS - 14, y1 = Math.max(...ys) + RS + 54;
        // the centre of a cluster: gold once every mission in it is done; its name under it
        const hubSvg = f => hubs.map(h => { const all = h.idx.every(i => f[i]);
            return `<g transform="translate(${h.x},${h.y})"><circle r="14" fill="${all ? 'var(--gold)' : 'var(--bg-3)'}" stroke="#000" stroke-width="3"/>
                ${h.ordered ? `<path d="M -5 -4 L 1 0 L -5 4 M 1 -4 L 7 0 L 1 4" fill="none" stroke="${all ? '#000' : '#fff'}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>` : `<circle r="3.5" fill="${all ? '#000' : '#fff'}"/>`}
                <text class="jjnm-lbl" y="28" text-anchor="middle" font-size="9.5" font-weight="900">${wrap(h.name.toUpperCase(), 14, 2).map((l, k) => `<tspan x="0" dy="${k ? 10.5 : 0}">${esc(l)}</tspan>`).join('')}</text></g>`; }).join('');
        return { pos, segs, hubs, groups, order, hubSvg, x0, x1, y0, y1 };
    }

    function strip(container, list, st, f, CL, an) {
        if (M.stripOff) { window.removeEventListener('scroll', M.stripOff); M.stripOff = null; }
        container.querySelectorAll('.jjnm-strip, .jjnm-sp, .jjnm-shade').forEach(x => x.remove());     // redrawn in place
        const W = window.innerWidth, big = !!M.big, H = big ? Math.round(window.innerHeight * 0.75) : SH, opening = big && M.big === 'opening';
        if (opening) M.big = true;
        if (!big) document.body.style.overflow = '';
        let road = '', dots = '', lbl = '', proad = '';
        // the road tab: one even wave, up and down with a loop at each end, and every stop spaced evenly
        // along it, loops included
        // the mini map leaves out divider stops (sections, acts): only missions are spaced along it
        const keep = list.map((c, i) => i).filter(i => !isDiv(list[i]));
        const wv = !M.free && keep.length > 1 ? (big ? waveBig(keep.length, W, H - 3 - 34) : waveOf(keep.length, W, H)) : null;
        const wave = wv && { d: wv.d, L: wv.L, s: [], pt: [] };
        if (wave) keep.forEach((i, k) => { wave.s[i] = wv.s[k]; wave.pt[i] = wv.pt[k]; });
        // free tabs: piece by piece, left to right in the map's order (section stop, its clusters, its single
        // missions in columns of 4), each cluster shrunk to the strip's height, with room between so none touch
        let mini = null, rad = null; const goldAll = new Set(), ownHub = new Map();
        if (CL) {
            const hgt = H - 3 - (big ? 34 : 0), half = (hgt - 16) / 2, GAP = 9, VG = 5;     // rings keep clear of the strip's top and bottom
            mini = new Array(list.length); rad = new Array(list.length).fill(3.3);
            // pieces: a section stop, a cluster, or a few single missions in columns of 4. Each piece knows its
            // own points (relative to its middle) and its size.
            const parts = [];
            CL.order.forEach(o => {
                if (o.t === 'div') return;      // section stops aren't shown here
                if (o.t === 'path') { parts.push({ path: true, idx: o.idx }); return; }   // a path: its stops along a road
                // a single mission: one stop of its own, a piece like a cluster; it gets the gold ring once done
                if (o.t === 'ones') { o.idx.forEach(i => { const r0 = 6.2, g = { own: null, idx: [i], x: 0, y: 0, ordered: false, loose: true, all: !!f[i] };
                        CL.groups.push(g); const ringR = 10;     // the node fills its ring, with a little room
                        parts.push({ pts: [{ i, x: 0, y: 0, r: r0 }], w: 2.1 * ringR, h: 2.1 * ringR, g, sc: 1, hub: { x: 0, y: 0 }, ringR }); });
                    return; }
                const g = CL.groups[o.gi];
                // a region with one mission: just that mission's dot, no region stop
                if (g.own !== null && g.idx.length === 1) { const i = g.idx[0]; g.all = f[i]; g.solo = true;
                    g.loose = true; g.all = !!f[i]; parts.push({ pts: [{ i, x: 0, y: 0, r: 6.2 }], w: 21, h: 21, g, sc: 1, hub: { x: 0, y: 0 }, ringR: 10 }); return; }
                const ids = (g.own !== null ? [g.own] : []).concat(g.idx), P = ids.map(i => CL.pos[i]);
                if (g.own === null) P.push(g);                                     // the centre stop
                let dmin = 1e9; P.forEach((p1, a1) => P.forEach((p2, a2) => { if (a2 > a1) dmin = Math.min(dmin, Math.hypot(p1.x - p2.x, p1.y - p2.y)); }));
                // the cluster sits in the middle of the smallest circle round all its stops (that's where its ring goes)
                const { x: mx, y: my, r: ext0 } = enclose(P), ext = Math.max(1, ext0);
                g.all = g.idx.every(i => f[i]);
                // shrink to fit the strip's height; the ring's room is always kept, so finishing a cluster moves nothing
                const sc = Math.min((half - 5) / ext, 9 / dmin), r0 = Math.min(3.3, dmin * sc * 0.34);
                const pts = ids.map(i => ({ i, x: (CL.pos[i].x - mx) * sc, y: (CL.pos[i].y - my) * sc, r: r0 }));
                const ringR = ext * sc + r0 * 2.2 + 3;     // room between the outer stops and the ring
                const w = 2.1 * ringR, h = 2.1 * ringR;     // the ring takes the same share of every piece, so all rings match
                parts.push({ pts, w, h, g, sc, hub: { x: (g.x - mx) * sc, y: (g.y - my) * sc }, ringR });
            });
            // the layout: in order, runs of rings (clusters and singles, all one size) and paths. On the strip the
            // rings sit in staggered lines and a path is a looped road; on the sheet, rows from the top (rings in a
            // honeycomb, a short path in the row, a long one a snake right across), all shrunk together to fit.
            if (parts.length) {
                const toks = []; parts.forEach(q => { const last = toks[toks.length - 1];
                    if (q.path) toks.push({ path: q }); else if (last && last.rings) last.rings.push(q); else toks.push({ rings: [q] }); });
                const place = (q, cx, cy, d) => { const sc2 = d / q.w;
                    q.pts.forEach(pt => { mini[pt.i] = { x: cx + pt.x * sc2, y: cy + pt.y * sc2 }; rad[pt.i] = pt.r * sc2; });
                    q.g.mx = cx + q.hub.x * sc2; q.g.my = cy + q.hub.y * sc2; q.g.ms = q.sc * sc2; q.g.rg = { cx, cy, r: q.ringR * sc2 };
                    if (q.g.all) { q.g.ring = { cx, cy, r: q.ringR * sc2 }; q.pts.forEach(pt => goldAll.add(pt.i)); } };
                const stop = (i, x, y, r) => { mini[i] = { x, y }; rad[i] = r; };
                const named = big && list.some(c => c.type === 'tier' || c.type === 'progress' || c.type === 'itemstep' || (['list', 'checklist', 'threshold'].includes(c.type) && (c.state.items || []).length));
                const roads = big ? layBig(toks, W, hgt, place, stop, f, named) : layMini(toks, W, hgt, place, stop, f);
                proad += roads;
                toks.forEach(t => { if (t.path && t.path.idx.every(i => f[i])) t.path.idx.forEach(i => goldAll.add(i)); });
                parts.length = 0;
            }
            // columns of pieces; while it's too wide, neighbouring clusters share a column, one above the other
            // (shrunk to fit the height together), wherever that saves the most width
            let cols = parts.map(q => [q]);
            if (!cols.length) cols = [];
            const cs = c => c.length < 2 ? 1 : Math.min(1, (hgt - 12 - VG * (c.length - 1)) / c.reduce((t, q) => t + q.h, 0));
            const cw = c => Math.max(...c.map(q => q.w)) * cs(c);
            const widthOf = () => cols.reduce((t, c) => t + cw(c), 0) + GAP * (cols.length - 1);
            while (widthOf() > W - 16) {
                let best = -1, gain = 0;
                for (let q = 0; q + 1 < cols.length; q++) { const m = cols[q].concat(cols[q + 1]);
                    if (m.length > 3 || !m.every(x => x.g)) continue;     // only clusters stack (never a section stop)
                    const g2 = cw(cols[q]) + cw(cols[q + 1]) + GAP - cw(m);
                    if (g2 > gain) { gain = g2; best = q; } }
                if (best < 0) break;
                cols.splice(best, 2, cols[best].concat(cols[best + 1]));
            }
            const tot = widthOf(), k = tot > W - 16 ? (W - 16) / tot : 1;
            let x = (W - tot * k) / 2;
            cols.forEach(c => { const sc2 = cs(c) * k, cwid = Math.max(...c.map(q => q.w)) * sc2, ch = (c.reduce((t, q) => t + q.h, 0)) * sc2 + VG * k * (c.length - 1);
                let y = hgt / 2 - ch / 2;
                c.forEach(q => { const cx = x + cwid / 2, cy = y + q.h * sc2 / 2;
                    q.pts.forEach(pt => { mini[pt.i] = { x: cx + pt.x * sc2, y: cy + pt.y * sc2 }; rad[pt.i] = pt.r * sc2; });
                    if (q.g) { q.g.mx = cx + q.hub.x * sc2; q.g.my = cy + q.hub.y * sc2; q.g.ms = q.sc * sc2; q.g.rg = { cx, cy, r: q.ringR * sc2 };
                        if (q.g.all) { q.g.ring = { cx, cy, r: q.ringR * sc2 }; q.pts.forEach(pt => goldAll.add(pt.i)); } }
                    y += q.h * sc2 + VG * k; });
                x += cwid + GAP * k; });
            const mp = (g, q) => ({ x: g.mx + (q.x - g.x) * g.ms, y: g.my + (q.y - g.y) * g.ms });
            // a cluster finished just now: its line draws on first, then its stops turn gold, its middle fades,
            // and its gold ring draws round it from a random point
            CL.groups.forEach(G => { G.just = G.all && an.old && !G.idx.every(i => an.old[i] === 'done'); G.T = 0; });
            CL.segs.forEach(g => { const G = CL.groups[g.gi], a2 = an.seg.get(g.key); if (G.just && a2) G.T = Math.max(G.T, a2[0] + a2[1]); });
            // a tier card's cluster: a grey ring round it always, and a lighter line along the ring for how far
            // into the current tier it is (from the top, clockwise); finished, the gold ring takes over
            // a counter on its own (a collectible: 12 of 30) gets the same: grey ring, lighter line for how far along
            CL.groups.forEach(G => { const tc = G.own !== null && list[G.own].type === 'tier' ? list[G.own]._orig : null;
                const pc = !tc && G.loose && G.idx.length === 1 && list[G.idx[0]].type === 'progress' ? list[G.idx[0]] : null;
                // every cluster and single not yet done has the grey ring; only tiers and counters draw their progress on it
                if (!G.rg || (G.all && !G.just)) return;
                let fr = 0;
                // a list or checklist on its own with items: how many of them are ticked
                const ic = !tc && !pc && G.loose && G.idx.length === 1 && ['list', 'checklist', 'threshold'].includes(list[G.idx[0]].type) && (list[G.idx[0]].state.items || []).length ? list[G.idx[0]] : null;
                if (pc) { const tot = +pc.state.total || 0; fr = tot ? Math.max(0, Math.min(1, (+pc.state.current || 0) / tot)) : 0; }
                else if (ic) { const it = ic.state.items; fr = it.filter(x => x.completed).length / it.length; }
                else if (tc) { const cur = +tc.state.current || 0; let prev = 0, amt = 0;
                    for (const t of tc.state.tiers || []) { const a = parseInt(t.amount) || 0; if (cur < prev + a) { amt = a; break; } prev += a; }
                    fr = amt ? Math.max(0, Math.min(1, (cur - prev) / amt)) : 0; }
                const { cx, cy, r } = G.rg;
                const rw = ringW(r);
                road += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="rgba(255,255,255,.16)" stroke-width="${rw}"/>`;
                if (fr > 0 && !G.all) road += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="rgba(255,255,255,.42)" stroke-width="${rw}" stroke-linecap="round" pathLength="1" stroke-dasharray="${fr.toFixed(3)} 2" transform="rotate(-90 ${cx} ${cy})"/>`; });
            // on the sheet: a tier card's name wraps round the outside of its ring, centred over the top
            // (and a counter's, like a collectible: 12 of 30)
            // (and a list or checklist connected on its own, whose items make its cluster)
            if (big) CL.groups.forEach((G, gi) => { const tc = G.own !== null && (list[G.own].type === 'tier' || G.idx.some(i => list[i].type === 'itemstep')) ? list[G.own]._orig
                    : G.loose && G.idx.length === 1 && (list[G.idx[0]].type === 'progress' || (['list', 'checklist', 'threshold'].includes(list[G.idx[0]].type) && (list[G.idx[0]].state.items || []).length)) ? list[G.idx[0]] : null;
                if (!tc || !G.rg) return;
                // the name's size fits it to the ring: a short name is bigger, a long one smaller, never cut short
                const { cx, cy, r } = G.rg, name = String(tc.state.title || tc.state.name || '').toUpperCase();
                // the count that goes round the bottom: •12/30•, or •COMPLETE• once done
                const S = tc.state, it = S.items || [];
                const [cur, tot] = tc.type === 'tier' ? [+S.current || 0, (S.tiers || []).reduce((a, t) => a + (parseInt(t.amount) || 0), 0)]
                    : tc.type === 'progress' ? [+S.current || 0, +S.total || 0] : [it.filter(x => x.completed).length, it.length];
                const done = G.all || (tot > 0 && cur >= tot), txt = done ? '•COMPLETE•' : `•${String(Math.min(cur, tot)).padStart(String(tot).length, '0')} OF ${tot}•`;   // as many digits as the total: 03 OF 90, 005 OF 123
                // one size for both, so the name over the top and the count under the bottom share the ring
                // without meeting (a little gap left at each side)
                const fs = Math.max(5.5, Math.min(11, (2 * Math.PI * (r + 8) - 28) / ((Math.max(1, name.length) + txt.length) * .68)));
                const R = r + ringW(r) / 2 + 2 + fs * .3, id = 'jjlb' + gi + '_' + Math.round(cx) + '_' + Math.round(cy);
                lbl += `<path id="${id}" d="M ${cx} ${cy + R} A ${R} ${R} 0 1 1 ${cx} ${cy - R} A ${R} ${R} 0 1 1 ${cx} ${cy + R}" fill="none"/>`
                    + `<text font-size="${fs}" font-weight="800" letter-spacing=".4" fill="${G.all ? 'var(--gold)' : 'rgba(255,255,255,.72)'}"><textPath href="#${id}" startOffset="50%" text-anchor="middle">${esc(name)}</textPath></text>`;
                // and round the bottom, reading left to right
                const Rb = r + ringW(r) / 2 + 2 + fs * .78, idb = id + 'b';
                lbl += `<path id="${idb}" d="M ${cx - Rb} ${cy} A ${Rb} ${Rb} 0 0 0 ${cx + Rb} ${cy}" fill="none"/>`
                    + `<text font-size="${fs}" font-weight="800" letter-spacing=".4" fill="${done ? 'var(--gold)' : 'rgba(255,255,255,.72)'}"><textPath href="#${idb}" startOffset="50%" text-anchor="middle">${txt}</textPath></text>`; });
            CL.groups.forEach(G => { if (!G.ring) return;
                const ring = `<circle cx="${G.ring.cx}" cy="${G.ring.cy}" r="${G.ring.r}" fill="none" stroke="var(--gold)" stroke-width="${ringW(G.ring.r)}"`;
                road += G.just ? `${ring} pathLength="1" transform="rotate(${Math.round(Math.random() * 360)} ${G.ring.cx} ${G.ring.cy})" style="stroke-dasharray:1.1 2;animation:jjnmRing 600ms ease ${G.T + 350}ms both"/>` : ring + '/>'; });
            // a finished cluster (gold) keeps its lines, path or spokes
            CL.segs.forEach(g => { const G0 = CL.groups[g.gi]; if (G0.solo) return; const G = G0, a = mp(G, g.pa), b = mp(G, g.pb), on = g.onf(f), an2 = an.seg.get(g.key), dd = `M ${a.x} ${a.y} L ${b.x} ${b.y}`;
                let seg = `<path d="${dd}" fill="none" stroke="rgba(255,255,255,.28)" stroke-width="1.2" stroke-linecap="round" stroke-dasharray="0.5 2.5"/>`;
                if (on || an2) seg += `<path d="${dd}" pathLength="1" fill="none" stroke="${ROADC}" stroke-width="1.6" stroke-linecap="round" style="stroke-dasharray:1 2;${an2 ? `animation:${an2[2] ? 'jjnmDraw' : 'jjnmUndraw'} ${an2[1]}ms linear ${an2[0]}ms both` : ''}"/>`;
                road += seg; });
            // a cluster's middle: white for spokes (do any), dark for a path (its next stop is the white one);
            // gone once the cluster is done
            CL.hubs.forEach(h => { if ((h.all || h.idx.every(i => f[i])) && !h.just) return; const q = mp(h, h);
                dots += `<circle cx="${q.x}" cy="${q.y}" r="${Math.min(3, 3 * k, (h.ms || 1) * 30)}" fill="${h.ordered ? LATER : '#fff'}" stroke="#000" stroke-width="1" ${h.just ? `style="animation:jjnmFade 300ms ease ${h.T}ms both"` : ''}/>`; });
            CL.groups.forEach(G => { if (G.own !== null) ownHub.set(G.own, G); });
        }
        const at = i => wave ? wave.pt[i] : mini ? mini[i] : null;
        if (wave && big) { rad = []; const rr = Math.max(5, Math.min(12, (wv.gap || 40) * .2)); keep.forEach(i => { rad[i] = rr; }); }
        const RW = big ? 2 : 1;     // the sheet's roads are twice as thick
        if (wave) {
            road += `<path d="${wave.d}" fill="none" stroke="rgba(255,255,255,.28)" stroke-width="${2 * RW}" stroke-linecap="round" stroke-dasharray="${0.5 * RW} ${3.5 * RW + (big ? 2 : 0)}"/>`;
            keep.forEach((i, k) => { if (!k) return; const p0 = keep[k - 1], on = f[p0] && f[i];
                // the road from the mission before (any divider between counts as part of it)
                const a = an.seg.get('w' + i);
                if (!(on || a)) return;
                const s0 = wave.s[p0], len = wave.s[i] - s0;
                road += `<path d="${wave.d}" fill="none" stroke="${ROADC}" stroke-width="${2.6 * RW}" stroke-linecap="round" style="--g:${2 * wave.L}px;stroke-dasharray:${len}px ${2 * wave.L}px;stroke-dashoffset:${-s0}px;${a ? `animation:${a[2] ? 'jjnmSD' : 'jjnmSU'} ${a[1]}ms linear ${a[0]}ms both` : ''}"/>`; });
        }
        list.forEach((c, i) => { const q = at(i);
            if (isDiv(c) || !q) return;
            // a mission with steps that's started but not finished: the done colour, 30% darker
            const started = sections(c) && st[i] !== 'done' && (c.type === 'progress' ? (+c.state.current || 0) > 0 : (c.state.items || []).some(x => x.completed));
            // a cluster's middle card (a region, a challenge): as above — white for spokes, dark for a path, gone when done
            const H0 = ownHub.get(i);
            if (H0 && (H0.all || H0.idx.every(j => f[j])) && !H0.just) return;
            const dot = (k, extra) => { const fill = H0 ? (H0.ordered ? LATER : '#fff') : goldAll.has(i) ? 'var(--gold)' : k === 'done' ? (sections(c) ? 'var(--gold)' : FILLD) : started && k === st[i] ? 'color-mix(in srgb, var(--color-4) 70%, #000)' : k === 'available' ? '#fff' : LATER;
                return `<circle cx="${q.x}" cy="${q.y}" r="${rad ? rad[i] : 3.3}" fill="${fill}" stroke="#000" stroke-width="${rad ? Math.min(1, rad[i] / 3) : 1}" ${extra || ''}/>`; };
            const Gj = CL && CL.groups.find(G => G.just && (G.idx.includes(i) || G.own === i));
            if (Gj && H0) { dots += dot(an.old[i] || st[i], `style="animation:jjnmFade 300ms ease ${Gj.T}ms both"`); return; }
            if (Gj) { goldAll.delete(i); dots += dot(an.old[i] || 'later');
                dots += `<circle cx="${q.x}" cy="${q.y}" r="${rad ? rad[i] : 3.3}" fill="var(--gold)" stroke="#000" stroke-width="${rad ? Math.min(1, rad[i] / 3) : 1}" style="animation:jjnmIn 300ms ease ${Gj.T + 100}ms both"/>`; return; }
            dots += dot(st[i]);
            // a stop that changed keeps its old look until the road reaches it
            if (an.old && an.old[i] !== undefined && an.old[i] !== st[i]) dots += dot(an.old[i], `style="pointer-events:none;animation:jjnmFade 260ms ease ${an.at.has(i) ? an.at.get(i) : an.total}ms both"`); });
        const el = document.createElement('div');
        el.className = 'jjnm-strip' + (big ? ' big' : '');
        el.style.height = H + 'px';
        el.innerHTML = (big ? '<div class="bgl"><div class="grab"></div></div>' : '') + `<svg width="${W}" height="${H - 3 - (big ? 22 : 0)}"${big ? ' style="position:relative;margin-top:22px"' : ''}><g class="road">${road}</g>${proad ? `<g class="proad"${opening ? ' style="animation:jjnmIn 260ms ease 520ms both"' : ''}>${proad}</g>` : ''}${dots}${lbl ? `<g class="lbl"${opening ? ' style="animation:jjnmIn 220ms ease 400ms both"' : ''}>${lbl}</g>` : ''}</svg>`;
        const foot = document.getElementById('frozenFooter'), fh = foot && foot.offsetHeight ? Math.max(0, window.innerHeight - foot.getBoundingClientRect().top) : 0;
        el.style.bottom = fh + 'px';
        // opened up: the page behind dims, and tapping it (or the handle) folds the map back down
        if (big) { const sh = document.createElement('div'); sh.className = 'jjnm-shade' + (opening ? ' in' : ''); sh.style.bottom = (fh + H) + 'px';
            sh.onclick = () => fold(); container.appendChild(sh); document.body.style.overflow = 'hidden'; }
        container.appendChild(el);
        // the pieces (each cluster or single, by its ring), so the map can move them between the strip and the sheet
        const pieces = CL ? CL.groups.filter(G => G.rg).map(G => ({ key: G.own !== null ? G.own : G.idx[0], cx: G.rg.cx, cy: G.rg.cy, r: Math.max(4, G.rg.r),
            fill: G.idx.every(i => f[i]) ? 'var(--gold)' : G.idx.some(i => f[i]) ? FILLD : LATER })) : [];
        // each stop of a path is a piece of its own
        if (CL) CL.order.forEach(o => { if (o.t === 'path') o.idx.forEach(i => { if (mini[i]) pieces.push({ key: 'p' + i, cx: mini[i].x, cy: mini[i].y, r: Math.max(3, rad[i]) + 1 }); }); });
        const svgEl = el.querySelector('svg');
        if (!big) { const b = svgEl.getBoundingClientRect(); M.small = pieces.map(P => ({ key: P.key, sx: b.left + P.cx, sy: b.top + P.cy, r: P.r }));
            M.smallW = wave ? keep.map(i => ({ i, sx: b.left + wave.pt[i].x, sy: b.top + wave.pt[i].y })) : null; }
        const reveal = (open, ms) => { const bg = el.querySelector('.bgl'); if (!bg) return; const k = [{ transform: `translateY(${H - SH}px)` }, { transform: 'none' }];
            bg.animate(open ? k : k.reverse(), { duration: ms, easing: open ? 'cubic-bezier(.22,.9,.24,1)' : 'cubic-bezier(.6,0,.4,1)', fill: 'both' }); };
        // the road tab: the stops travel to their places, then the road draws in from both ends of every stretch
        if (opening) { reveal(true, 560);
            if (wave) { const t = morphW(el, svgEl, wave, keep, M.smallW || [], true); drawIn(svgEl, wave, keep, t - 60, 380); }
            else morph(el, svgEl, pieces, M.small || [], true); }
        if (!big && M.drawIn && wave) drawIn(svgEl, wave, keep, 0, 320);
        M.drawIn = false;
        const fold = after => { if (M.folding) return; M.folding = true; M.big = false; document.body.style.overflow = '';
            const sh = container.querySelector('.jjnm-shade'); if (sh) sh.classList.add('out');
            let t;
            svgEl.querySelectorAll('.lbl, .proad').forEach(lb => lb.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: 'both' }));
            if (wave) { svgEl.querySelector('.road').animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'both' }); t = morphW(el, svgEl, wave, keep, M.smallW || [], false, 140); M.drawIn = true; }
            else t = morph(el, svgEl, pieces, M.small || [], false);
            setTimeout(() => reveal(false, 520), Math.max(0, t - 520));
            setTimeout(() => { M.folding = false; M.redraw && M.redraw(); if (after) after(); }, t + 10); };
        if (big) el.querySelector('.bgl').onclick = () => fold();
        // drawn again mid-animation: carry on from where it had got to
        if (an.offset) el.querySelectorAll('[style*="animation"]').forEach(x => { if (x.getAnimations) x.getAnimations().forEach(a => { a.currentTime = an.offset; }); });
        const sp2 = document.createElement('div'); sp2.className = 'jjnm-sp'; sp2.style.height = (SH + 8) + 'px'; container.appendChild(sp2);
        const band = () => { const t = Math.max(...['frozenHeader', 'frozenTabs'].map(id => { const e = document.getElementById(id); return e ? e.getBoundingClientRect().bottom : 0; }));
            return { t, b: window.innerHeight - SH - fh }; };
        // tap or drag: the map goes to the stop nearest the finger
        const go = (x, yy) => { const box = el.getBoundingClientRect(), { t, b } = band();
            let best = 0, bd = 1e9; list.forEach((_, i) => { const q = at(i); if (!q) return; const dd = (q.x - x) ** 2 + ((q.y - (yy - box.top)) / 3) ** 2; if (dd < bd) { bd = dd; best = i; } });
            an.jump(list[best]._orig || list[best], (t + b) / 2); };
        // folded: a tap opens it up to half the page; a drag along it still runs the page to the stop under the finger.
        // opened: tap a stop to go to its card (the map folds back down)
        const svg = el.querySelector('svg');
        svg.onpointerdown = e => { svg.setPointerCapture(e.pointerId); const x0 = e.clientX, y0 = e.clientY; let drag = false;
            svg.onpointermove = ev => { if (!drag && Math.hypot(ev.clientX - x0, ev.clientY - y0) > 8) drag = true; if (drag && !big) go(ev.clientX, ev.clientY); };
            svg.onpointerup = ev => { svg.onpointermove = svg.onpointerup = null; if (drag) return;
                if (!big) { M.big = 'opening';
                    svgEl.querySelectorAll('.lbl, .proad').forEach(lb => lb.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: 'both' }));
            if (wave) { svgEl.querySelector('.road').animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, fill: 'both' }); setTimeout(() => M.redraw && M.redraw(), 150); }
                    else M.redraw && M.redraw();
                    return; }
                const box = svg.getBoundingClientRect(); let best = -1, bd = 1e9;
                list.forEach((_, i) => { const q = at(i); if (!q) return; const dd = Math.hypot(q.x - (ev.clientX - box.left), q.y - (ev.clientY - box.top)); if (dd < bd) { bd = dd; best = i; } });
                if (best < 0 || bd > 30) return;
                const card = list[best]._orig || list[best];
                fold(() => { const { t, b } = band(); an.jump(card, (t + b) / 2); }); };
            svg.onpointercancel = () => { svg.onpointermove = svg.onpointerup = null; }; };
    }

    // Moving things between the strip and the sheet. For smooth frames each moving piece is lifted out of the map
    // into a little layer of its own (moved by the graphics chip, not redrawn), then put back when it lands.
    const NS = 'http://www.w3.org/2000/svg';
    function lift(el, svg, items) {
        const sb = svg.getBoundingClientRect(), eb = el.getBoundingClientRect(), ox = sb.left - eb.left, oy = sb.top - eb.top;
        return items.map(it => { const R = it.r + 3, d = document.createElement('div'), s2 = document.createElementNS(NS, 'svg');
            d.style.cssText = `position:absolute;left:${ox + it.cx - R}px;top:${oy + it.cy - R}px;width:${2 * R}px;height:${2 * R}px;will-change:transform;pointer-events:none;z-index:2`;
            s2.setAttribute('width', 2 * R); s2.setAttribute('height', 2 * R); s2.setAttribute('viewBox', `${it.cx - R} ${it.cy - R} ${2 * R} ${2 * R}`); s2.style.overflow = 'visible';
            it.els.forEach(e => { e._jjp = e.parentNode; s2.appendChild(e); }); d.appendChild(s2); el.appendChild(d);
            return { ...it, d, sx: sb.left + it.cx, sy: sb.top + it.cy }; });
    }
    const land = (svg, lifted) => lifted.forEach(L => { L.els.forEach(e => (e._jjp || svg).appendChild(e)); L.d.remove(); });   // each back where it came from
    const T = (x, y, k) => `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${k.toFixed(3)})`;
    // open: shrink to a node where it was, travel, spring open a little past its size; close: the other way
    const path = (open, dx, dy, ks, node, over) => open
        ? [{ transform: T(dx, dy, ks), offset: 0 }, { transform: T(dx, dy, node), offset: .18 }, { transform: T(0, 0, node), offset: .6 }, { transform: T(0, 0, over), offset: .84 }, { transform: T(0, 0, 1), offset: 1 }]
        : [{ transform: T(0, 0, 1), offset: 0 }, { transform: T(0, 0, node), offset: .22 }, { transform: T(dx, dy, node), offset: .74 }, { transform: T(dx, dy, ks * over), offset: .9 }, { transform: T(dx, dy, ks), offset: 1 }];
    function fly(el, svg, items, small, open, D, delay, keyOf, over) {
        const L = lift(el, svg, items); let last = null;
        const eb = el.getBoundingClientRect();
        L.forEach((it, j) => { const S = small.find(q => q.key === keyOf(it)), node = Math.min(1, 6 / it.r);
            const dx = S ? S.sx - it.sx : 0, dy = S ? S.sy - it.sy : window.innerHeight - it.sy + 20, ks = S ? S.r / it.r : node;
            // all together (no stagger): each climbs its own lane, then slides along its row, so none ever cross
            const o = { duration: D, delay: delay || 0, easing: 'ease-in-out', fill: 'both' };
            if (!it.fill) { last = it.d.animate(path(open, dx, dy, ks, Math.min(node, ks), over), o); return; }
            // a cluster: its ring, stops and lines all draw in to its middle and become one node; the node travels;
            // then the cluster grows back out of it
            const z = .001, RN = 5, nd = document.createElement('div');
            nd.style.cssText = `position:absolute;left:${it.sx - eb.left - RN}px;top:${it.sy - eb.top - RN}px;width:${2 * RN}px;height:${2 * RN}px;border-radius:50%;background:${it.fill};will-change:transform;pointer-events:none;z-index:3`;
            el.appendChild(nd); it.nd = nd;
            // opening: up its own lane to its row's height, then across to its place; closing: across, then down
            last = it.d.animate(open
                ? [{ transform: T(dx, dy, ks), offset: 0 }, { transform: T(dx, dy, z), offset: .18 }, { transform: T(dx, 0, z), offset: .4 }, { transform: T(0, 0, z), offset: .62 }, { transform: T(0, 0, over), offset: .84 }, { transform: T(0, 0, 1), offset: 1 }]
                : [{ transform: T(0, 0, 1), offset: 0 }, { transform: T(0, 0, z), offset: .2 }, { transform: T(dx, 0, z), offset: .44 }, { transform: T(dx, dy, z), offset: .7 }, { transform: T(dx, dy, ks * over), offset: .88 }, { transform: T(dx, dy, ks), offset: 1 }], o);
            nd.animate(open
                ? [{ transform: T(dx, dy, z), offset: 0 }, { transform: T(dx, dy, 1), offset: .18 }, { transform: T(dx, 0, 1), offset: .4 }, { transform: T(0, 0, 1), offset: .62 }, { transform: T(0, 0, z), offset: .72 }, { transform: T(0, 0, z), offset: 1 }]
                : [{ transform: T(0, 0, z), offset: 0 }, { transform: T(0, 0, 1), offset: .2 }, { transform: T(dx, 0, 1), offset: .44 }, { transform: T(dx, dy, 1), offset: .7 }, { transform: T(dx, dy, z), offset: .82 }, { transform: T(dx, dy, z), offset: 1 }], o); });
        if (last && open) last.finished.then(() => { land(svg, L); L.forEach(it => it.nd && it.nd.remove()); }).catch(() => {});
        return D + (delay || 0);
    }
    // the free tabs: a piece is a cluster or single and everything drawn within its ring
    function morph(el, svg, pieces, small, open) {
        if (!pieces.length || !svg.animate) return 0;
        const items = pieces.map(P => ({ ...P, els: [] }));
        svg.querySelectorAll(':scope > g.road > *, :scope > circle').forEach(e => {
            let x, y; if (e.tagName === 'circle') { x = +e.getAttribute('cx'); y = +e.getAttribute('cy'); }
            else { const m = /M\s*([-\d.]+)[ ,]+([-\d.]+)/.exec(e.getAttribute('d') || ''); if (!m) return; x = +m[1]; y = +m[2]; }
            let best = null, bd = 1e9; items.forEach(g => { const d = Math.hypot(g.cx - x, g.cy - y); if (d < g.r + 6 && d < bd) { bd = d; best = g; } });
            if (best) best.els.push(e); });
        return fly(el, svg, items.filter(i => i.els.length), small, open, open ? 600 : 480, 0, it => it.key, open ? 1.14 : 1.1);
    }
    // the road tab: each stop is a piece
    function morphW(el, svg, wave, keep, small, open, delay) {
        if (!svg.animate || !small.length) return 0;
        const by = new Map(keep.map(i => [Math.round(wave.pt[i].x) + ',' + Math.round(wave.pt[i].y), { key: i, cx: wave.pt[i].x, cy: wave.pt[i].y, r: 3.3, els: [] }]));
        svg.querySelectorAll(':scope > circle').forEach(c => { const it = by.get(Math.round(+c.getAttribute('cx')) + ',' + Math.round(+c.getAttribute('cy')));
            if (it) { it.els.push(c); it.r = Math.max(it.r, +c.getAttribute('r') || 0); } });
        const sm = small.map(q => ({ key: q.i, sx: q.sx, sy: q.sy, r: 3.3 }));
        return fly(el, svg, [...by.values()].filter(i => i.els.length), sm, open, open ? 560 : 440, delay, it => it.key, 1.2);
    }
    // the road draws in: every stretch between two stops grows from both of its stops at once and meets in the
    // middle, all together, done and not done alike (short pieces of line in a mask, cheap to draw)
    function drawIn(svg, wave, keep, delay, ms) {
        if (!svg.animate) return;
        measure(wave.d);
        const id = 'jjdi' + Math.random().toString(36).slice(2, 8), P = MEAS.firstChild;
        const defs = document.createElementNS(NS, 'defs'), mask = document.createElementNS(NS, 'mask');
        mask.setAttribute('id', id); mask.setAttribute('maskUnits', 'userSpaceOnUse'); mask.setAttribute('x', -50); mask.setAttribute('y', -50); mask.setAttribute('width', 4000); mask.setAttribute('height', 4000);
        defs.appendChild(mask); svg.insertBefore(defs, svg.firstChild);
        const line = (a, b) => { const n = Math.max(2, Math.ceil(Math.abs(b - a) / 4)), pts = [];
            for (let k = 0; k <= n; k++) { const q = P.getPointAtLength(a + (b - a) * k / n); pts.push(q.x.toFixed(1) + ',' + q.y.toFixed(1)); }
            return pts.join(' '); };
        const marks = [0, ...keep.map(i => wave.s[i]), wave.L];
        for (let k = 1; k < marks.length; k++) { const a = marks[k - 1], b = marks[k], mid = (a + b) / 2, h = (b - a) / 2 + 1;
            [[a, mid + 1], [b, mid - 1]].forEach(([from, to]) => { const pl = document.createElementNS(NS, 'polyline');
                pl.setAttribute('points', line(from, to)); pl.setAttribute('fill', 'none'); pl.setAttribute('stroke', '#fff'); pl.setAttribute('stroke-width', 20);
                pl.style.strokeDasharray = `${h + 2} ${h + 2}`; pl.style.strokeDashoffset = `${h + 2}`; mask.appendChild(pl);
                pl.animate([{ strokeDashoffset: `${h + 2}` }, { strokeDashoffset: '0' }], { duration: ms, delay: Math.max(0, delay), easing: 'ease-out', fill: 'both' }); }); }
        svg.querySelector('.road').setAttribute('mask', `url(#${id})`);
    }

    // ----- paths, and the free tabs' layouts -----
    // A path on the strip is a looped road like the story wave: up and down, round half-circle ends, its stops
    // spaced evenly along it with one on every turn, so every loop looks the same. Packed: tighter loops, the
    // stops kept a fair size.
    function loops(x0, top, bot, r, need) {
        const run = bot - top, per = run + Math.PI * r, m = need <= run ? 1 : 1 + Math.ceil((need - run) / per);
        let d = `M ${x0} ${top}`;
        for (let k = 0; k < m; k++) { const x = x0 + k * 2 * r, down = k % 2 === 0;
            d += ` L ${x} ${down ? bot : top}`; if (k < m - 1) d += ` A ${r} ${r} 0 0 ${down ? 0 : 1} ${x + 2 * r} ${down ? bot : top}`; }
        return { d, w: (m - 1) * 2 * r };
    }
    const pathRoad = (pts, on, w) => `<polyline points="${pts}" fill="none" stroke="${on ? ROADC : 'rgba(255,255,255,.32)'}" stroke-width="${on ? w * 1.3 : w}" ${on ? '' : `stroke-dasharray="${(w * .35).toFixed(2)} ${(w * 2.2).toFixed(2)}"`} stroke-linecap="round"/>`;
    function layMini(toks, W, H, place, stop, f) {
        const H2 = H - 8, avail = W - 14, G = 6;
        const geo = (d, R) => { const py = R > 1 ? (H2 - d) / (R - 1) : 0, px = Math.max(d + 2, 2 * Math.sqrt(Math.max(0, (d + 2) ** 2 - py ** 2))); return { py, px }; };
        const pathGeo = sp => { const nr = Math.min(4.5, sp * .38), r = Math.max(3.5, nr + 1.5, Math.min((H - 8 - 2 * nr) * .3, sp * .95)); return { sp, nr, r, top: 4 + nr + r, bot: H - 4 - nr - r }; };
        const plan = (n, sp) => { const g = pathGeo(sp), run = g.bot - g.top;
            if ((n - 1) * sp <= run || (n > 1 && run / (n - 1) >= 2 * g.nr + 1.5 && (n - 1) * sp <= run * 1.6)) { const s2 = Math.min(sp, n > 1 ? run / (n - 1) : sp); return { ...g, sp: s2, phase: 0, need: (n - 1) * s2, straight: true }; }
            const per = run + Math.PI * g.r, q = Math.max(1, Math.round(per / sp)), sp2 = per / q, phase = (run + Math.PI * g.r / 2) % sp2;
            return { ...g, sp: sp2, phase, need: phase + (n - 1) * sp2 + .01 }; };
        const widthOf = (t, d, R, sp) => { if (t.rings) { const m = t.rings.length, R2 = Math.min(R, m), { px } = geo(d, R), C2 = Math.ceil(m / R2); return (C2 - 1) * px + (R2 > 1 && m > 1 ? px / 2 : 0) + d; }
            const g = plan(t.path.idx.length, sp); return loops(0, g.top, g.bot, g.r, g.need).w + 2 * g.nr; };
        const total = (d, R, sp) => toks.reduce((a, t) => a + widthOf(t, d, R, sp), 0) + G * (toks.length - 1);
        const fit = (fn, lo, hi) => { if (!fn(lo)) return null; for (let it = 0; it < 30; it++) { const m = (lo + hi) / 2; if (fn(m)) lo = m; else hi = m; } return lo; };
        // rings as big as fit with paths at a comfortable spacing; if that leaves rings too small, paths pack tighter
        let best = { d: 0, R: 2, sp: 12 };
        for (let R = 2; R <= 4; R++) { if (R > 2 && best.d >= 16) break;
            const ok = (m, sp) => { const { py } = geo(m, R); return (R <= 2 || 2 * py >= m + 2) && total(m, R, sp) <= avail; };
            const top = Math.min(H2, R === 2 ? H2 : H2 / 1.4);
            let d = fit(m => ok(m, 12), 2, top), sp = 12;
            if (d === null || d < 14) { const d2 = Math.min(14, top), sp2 = fit(v => ok(d2, v), 6.5, 12);
                if (sp2 !== null) { d = d2; sp = sp2; } else { d = fit(m => ok(m, 6.5), 2, d2) || 2; sp = 6.5; } }
            if (d > best.d + .2) best = { d, R, sp }; }
        { const sp3 = fit(v => total(best.d, best.R, v) <= avail, best.sp, 18); if (sp3) best.sp = sp3; }      // room to spare: paths spread out
        const { d, R } = best, { py, px } = geo(d, R);
        let x = (W - total(d, R, best.sp)) / 2, out = '';
        toks.forEach(t => { const w = widthOf(t, d, R, best.sp);
            if (t.rings) { const m = t.rings.length, R2 = Math.min(R, m), top = H / 2 - (R2 - 1) * py / 2;
                t.rings.forEach((q, k) => { const c = Math.floor(k / R2), z = k % R2, row = R2 > 2 && c % 2 ? R2 - 1 - z : z;
                    place(q, x + d / 2 + c * px + (row % 2) * px / 2, R2 > 1 ? top + row * py : H / 2, d); }); }
            else { const idx = t.path.idx, n = idx.length, g = plan(n, best.sp), L = loops(x + g.nr, g.top, g.bot, g.r, g.need);
                const len = measure(L.d), span = (n - 1) * g.sp, P = MEAS.firstChild, start = g.straight ? (len - span) / 2 : g.phase;
                // the whole path sits midway between the strip's top and bottom
                let lo = 1e9, hi = -1e9; for (let v = 0; v <= span; v += Math.max(1, span / 40)) { const y = P.getPointAtLength(start + v).y; lo = Math.min(lo, y); hi = Math.max(hi, y); }
                const dy = (H - hi - lo) / 2, at = idx.map((_, k) => start + k * g.sp);
                idx.forEach((i, k) => { const q = P.getPointAtLength(at[k]); stop(i, q.x, q.y + dy, g.nr); });
                idx.forEach((i, k) => { if (!k) return; const pts = [];
                    for (let z = 0; z <= 6; z++) { const q = P.getPointAtLength(at[k - 1] + (at[k] - at[k - 1]) * z / 6); pts.push(q.x.toFixed(1) + ',' + (q.y + dy).toFixed(1)); }
                    out += pathRoad(pts.join(' '), f[idx[k - 1]] && f[i], 1.4); }); }
            x += w + G; });
        return out;
    }
    // the sheet: rows from the top in order. Rings in a honeycomb (two rows interlock with the same gap as across),
    // a short path sits in its row, a long one is a snake right across with round ends. Everything shrinks
    // together (rings, gaps, stops, spacing) until it fits the sheet.
    function layBig(toks, W, Hmax, place, stop, f, named) {
        let Y0 = 0;
        const run = (k, draw) => {
            const pad = 18 + (named ? 14 : 0), D = 74 * k, gap = 22 * k + (named ? 30 : 0),   /* names round the rings need room that doesn't shrink */ Rr = D / 2, s = 46 * k, avail = W - 2 * pad, nr = Math.max(3, 9 * k);
            const T = []; toks.forEach(t => { if (t.rings) t.rings.forEach(q => T.push({ t: 'cell', q, w: D }));
                else { const n = t.path.idx.length, w = (n - 1) * s + 2 * nr + 4; T.push(w <= avail ? { t: 'short', idx: t.path.idx, w } : { t: 'long', idx: t.path.idx }); } });
            let y = (draw ? Y0 : 0) + 16 * k + (named ? 16 : 0), row = [], rw = 0, prevCells = 0, out = '';
            const per = Math.max(1, Math.floor((avail + gap) / (D + gap))), lw = Math.max(1.4, 2.6 * k);
            const seg = (a, b, i0, i1) => { out += pathRoad(`${a.x.toFixed(1)},${a.y.toFixed(1)} ${b.x.toFixed(1)},${b.y.toFixed(1)}`, f[i0] && f[i1], lw); };
            const flush = () => { if (!row.length) return;
                const allCells = row.every(t => t.t === 'cell'), h = row.some(t => t.t === 'cell') ? D : 30 * k;
                if (allCells && prevCells) y -= (D + gap) * (1 - .866);
                let x = (W - rw) / 2;
                row.forEach(t => { const cy = y + h / 2;
                    if (t.t === 'cell') { if (draw) place(t.q, x + Rr, cy, D); }
                    else if (draw) { const p = t.idx.map((i, q) => ({ x: x + nr + 2 + q * s, y: cy }));
                        t.idx.forEach((i, q) => { stop(i, p[q].x, p[q].y, nr); if (q) seg(p[q - 1], p[q], t.idx[q - 1], i); }); }
                    x += t.w + gap; });
                prevCells = allCells ? row.length : 0; y += h + (allCells ? gap : 14 * k); row = []; rw = 0; };
            T.forEach(t => {
                if (t.t === 'long') { flush();
                    const turn = 22 * k, x1 = pad + turn, x2 = W - pad - turn, pr = Math.max(2, Math.floor((x2 - x1) / s) + 1), step = (x2 - x1) / (pr - 1), p = [];
                    t.idx.forEach((i, q) => { const r = Math.floor(q / pr), c = q % pr, ltr = r % 2 === 0; p.push({ x: ltr ? x1 + c * step : x2 - c * step, y: y + 12 * k + r * 2 * turn, r }); });
                    if (draw) t.idx.forEach((i, q) => { stop(i, p[q].x, p[q].y, nr); if (!q) return; const a = p[q - 1], b = p[q];
                        if (a.r !== b.r) { const rr = (b.y - a.y) / 2, on = f[t.idx[q - 1]] && f[i];
                            out += `<path d="M ${a.x} ${a.y} A ${rr} ${rr} 0 0 ${a.r % 2 === 0 ? 1 : 0} ${b.x} ${b.y}" fill="none" stroke="${on ? ROADC : 'rgba(255,255,255,.32)'}" stroke-width="${on ? lw * 1.3 : lw}" ${on ? '' : `stroke-dasharray="${(lw * .35).toFixed(2)} ${(lw * 2.2).toFixed(2)}"`} stroke-linecap="round"/>`; }
                        else seg(a, b, t.idx[q - 1], i); });
                    y += Math.ceil(t.idx.length / pr) * 2 * turn + 10 * k; prevCells = 0; return; }
                const cap = row.every(q => q.t === 'cell') && t.t === 'cell' && prevCells >= per ? per - 1 : 1e9;
                if (row.length && (rw + gap + t.w > avail || row.length >= cap)) flush();
                rw += (row.length ? gap : 0) + t.w; row.push(t); });
            flush();
            return { h: y + 10 * k, out };
        };
        // as big as fits the sheet (up to 1.4x), shrinking as far as 0.3x when it's full; what's left is shared above and below
        let k = .3; for (let m = 1.4; m >= .3; m -= .02) if (run(m, false).h <= Hmax) { k = m; break; }
        const slack = Math.max(0, (Hmax - run(k, false).h) / 2);
        Y0 = slack; return run(k, true).out;
    }

    // the smallest circle round a few points (checked by pairs and threes; clusters are small)
    function enclose(P) {
        if (P.length === 1) return { x: P[0].x, y: P[0].y, r: 0 };
        const inside = c => P.every(q => Math.hypot(q.x - c.x, q.y - c.y) <= c.r + 1e-6);
        let best = null;
        const tryC = c => { if (c && (!best || c.r < best.r) && inside(c)) best = c; };
        for (let a = 0; a < P.length; a++) for (let b = a + 1; b < P.length; b++) {
            const A = P[a], B = P[b]; tryC({ x: (A.x + B.x) / 2, y: (A.y + B.y) / 2, r: Math.hypot(A.x - B.x, A.y - B.y) / 2 });
            for (let c = b + 1; c < P.length; c++) { const C = P[c], d = 2 * (A.x * (B.y - C.y) + B.x * (C.y - A.y) + C.x * (A.y - B.y));
                if (Math.abs(d) < 1e-9) continue;
                const ux = ((A.x * A.x + A.y * A.y) * (B.y - C.y) + (B.x * B.x + B.y * B.y) * (C.y - A.y) + (C.x * C.x + C.y * C.y) * (A.y - B.y)) / d;
                const uy = ((A.x * A.x + A.y * A.y) * (C.x - B.x) + (B.x * B.x + B.y * B.y) * (A.x - C.x) + (C.x * C.x + C.y * C.y) * (B.x - A.x)) / d;
                tryC({ x: ux, y: uy, r: Math.hypot(A.x - ux, A.y - uy) }); } }
        return best;
    }

    // the strip for these cards. key: which nest and tab (a new key draws without animating); jump(card, mid): go to it
    function mini(container, components, key, free, jump) {
        css();
        const list = expandItems(expandTiers(gather(components.filter(c => TYPES.includes(c.type) || c.type === 'tier'))));
        if (list.filter(c => !isDiv(c)).length < 2) return;
        // tier cards always gather into clusters, on any tab (the first tab too)
        M.free = !!free || list.some(c => c.type === 'tierstep' || c.state.mapGroup); M.lk = links(list, M.free);
        COLS_F = Math.max(4, Math.min(8, Math.round((container.clientWidth || window.innerWidth) / 95)));
        const CL = M.free ? freeLayout(list) : null, st = sStatuses(list, M.lk, M.free), f = sFlow(list, M.lk);
        // the roads that are on now, against last time: new ones draw on, lost ones pull back, one after another
        const segs = CL ? CL.segs.map(g => ({ key: g.key, i: g.i, on: !!g.onf(f) }))
            : (() => { const keep = list.map((c, i) => i).filter(i => !isDiv(list[i]));
                return keep.slice(1).map((i, k) => ({ key: 'w' + i, i, on: !!(f[keep[k]] && f[i]) })); })();
        const P = M.sKey === key ? M.sPrev : null;
        const seg = new Map(), at = new Map(); let t = 0;
        if (P) { const grow = segs.filter(g => g.on && !P.trav.has(g.key)), shrink = segs.filter(g => !g.on && P.trav.has(g.key)).reverse();
            grow.forEach(g => { seg.set(g.key, [t, 160, true]); t += 160; at.set(g.i, t); });
            shrink.forEach(g => { seg.set(g.key, [t, 160, false]); at.set(g.i, t); t += 160; }); }
        M.sKey = key; M.sPrev = { trav: new Set(segs.filter(g => g.on).map(g => g.key)), st };
        let an = { seg, at, total: t, old: P ? P.st : null, jump }, now = performance.now();
        const same = P && !seg.size && P.st.length === st.length && P.st.every((v, i) => v === st[i]);
        // (not when the sheet is opening or folding: that's a fresh draw with its own timing)
        if (same && M.big !== 'opening' && !M.folding && M.sLast && M.sLast.key === key && now - M.sLast.t0 < M.sLast.t + 2000) an = { ...M.sLast.an, jump, offset: now - M.sLast.t0 };
        else M.sLast = { key, an, t0: now, t };
        strip(container, list, st, f, CL, an);
        M.redraw = () => mini(container, components, key, free, jump);
    }
    // a group's cards side by side, wherever they sit in the list: at the first one's place, its centre card first,
    // then the rest in the order they were added
    function gather(cards) {
        const out = [], seen = new Set();
        cards.forEach(c => { const g = c.state.mapGroup; if (!g || c.type === 'tier') { out.push(c); return; }
            if (seen.has(g)) return; seen.add(g);
            out.push(...cards.filter(x => x.state.mapGroup === g).sort((a, b) => (b.state.mapHub ? 1 : 0) - (a.state.mapHub ? 1 : 0) || (a.state.mapOrder || 0) - (b.state.mapOrder || 0))); });
        return out;
    }

    // ----- connect mode (STANDARD): tap cards to gather them into clusters for the mini map -----
    // A group is a name on its cards (mapGroup), their order (mapOrder), maybe a centre card (mapHub), and how it's
    // done: in order (each card after the first follows the one before: mapLink) or any order (mapAny).
    const GCOL = ['#e8a33d', '#5fb0e8', '#e86a8f', '#7fd17a', '#b08be8', '#e8d35f', '#5fd6c8', '#e8875f'];
    const KEYS = ['mapGroup', 'mapOrder', 'mapHub', 'mapLink', 'mapAny', 'mapPath'];
    // a path (mapPath) needs two or more cards; it runs in order, and has no middle card
    function tidy(cards, g) {
        let mem = gather(cards.filter(c => c.state.mapGroup === g)), path = mem.length > 1 && mem.some(c => c.state.mapPath);
        if (path) mem.forEach(c => { delete c.state.mapHub; });
        mem = gather(mem);
        const any = !path && mem.some(c => c.state.mapAny);
        let first = true;
        mem.forEach((c, k) => { c.state.mapOrder = k; c.state.mapAny = any || undefined; c.state.mapPath = path || undefined;
            if (c.state.mapHub) { c.state.mapLink = undefined; return; }
            c.state.mapLink = !any && !first ? true : undefined; first = false; });
    }
    function connect(container, components, onChange, key) {
        const C = M.conn && M.conn.key === key ? M.conn : null;
        const cards = components.filter(c => TYPES.includes(c.type) && !isDiv(c));
        const names = [...new Set(gather(cards).map(c => c.state.mapGroup).filter(Boolean))];
        const col = g => GCOL[names.indexOf(g) % GCOL.length];
        const label = g => { const h = cards.find(c => c.state.mapGroup === g && c.state.mapHub); return h ? title(h) : 'GROUP ' + (names.indexOf(g) + 1); };
        const redo = () => onChange();
        const foot = document.getElementById('frozenFooter'), fh = foot && foot.offsetHeight ? Math.max(0, window.innerHeight - foot.getBoundingClientRect().top) : 0;
        // not connecting: a second footer above the build footer that says to tap it; tapped, it becomes the mini
        // map, and the build footer below gives way to the connect options
        if (!C) {
            const bar = document.createElement('div');
            bar.className = 'jjnm-ask'; bar.style.bottom = fh + 'px';
            bar.textContent = 'TAP HERE TO CONNECT CARDS';
            bar.onclick = () => { M.conn = { key, g: null }; redo(); };
            container.appendChild(bar);
            const sp = document.createElement('div'); sp.style.height = (SH + 8) + 'px'; container.appendChild(sp);
            return false;
        }
        const g = C.g && names.includes(C.g) ? C.g : null; C.g = g;
        const any = g && cards.some(c => c.state.mapGroup === g && c.state.mapAny), isPath = g && cards.some(c => c.state.mapGroup === g && c.state.mapPath);
        const count = g ? cards.filter(c => c.state.mapGroup === g).length : 0;
        const opt = document.createElement('div');
        opt.className = 'jjnm-opts'; opt.style.height = (fh || 96) + 'px';
        opt.innerHTML = `<div class="hint">${g ? `<b style="color:${col(g)}">${esc(label(g))}</b> · ${(() => { const m = cards.filter(c => c.state.mapGroup === g); return m.length === 1 && (m[0].state.items || []).length > 1 ? 'its ' + m[0].state.items.length + ' items make the cluster · path needs 2 or more' : m.length === 1 ? 'tap to add more · path needs 2 or more' : isPath ? 'tap to add or take out' : 'tap to add or take out · hold for the middle'; })()}` : 'TAP A CARD TO START A GROUP, OR A COLOURED ONE TO EDIT IT'}</div>
            <div class="row">${g ? `<div class="t ${any || isPath ? '' : 'on'}" data-c="ord">IN<br>ORDER</div><div class="t ${any ? 'on' : ''}" data-c="any">ANY<br>ORDER</div><div class="t ${isPath ? 'on' : ''} ${count < 2 ? 'off' : ''}" data-c="path">PATH</div><div class="t" data-c="new">NEW<br>GROUP</div><div class="t" data-c="clr">CLEAR</div>` : ''}<div class="t done" data-c="done">DONE</div></div>`;
        const act = { ord: () => { cards.forEach(c => { if (c.state.mapGroup === g) { c.state.mapAny = undefined; delete c.state.mapPath; } }); tidy(cards, g); },
            any: () => { cards.forEach(c => { if (c.state.mapGroup === g) { c.state.mapAny = true; delete c.state.mapPath; } }); tidy(cards, g); },
            // a path: greyed out (does nothing) with only one card
            path: () => { if (count < 2) return; cards.forEach(c => { if (c.state.mapGroup === g) { c.state.mapPath = true; delete c.state.mapAny; } }); tidy(cards, g); },
            new: () => { C.g = null; },
            clr: () => { cards.forEach(c => { if (c.state.mapGroup === g) KEYS.forEach(k => delete c.state[k]); }); C.g = null; },
            done: () => { M.conn = null; } };
        opt.querySelectorAll('[data-c]').forEach(b2 => b2.onclick = () => { act[b2.dataset.c](); redo(); });
        container.appendChild(opt);
        // each card gets a cover: taps go to grouping, not to the card
        const put = (c, gname, hub) => { const old = c.state.mapGroup;
            KEYS.forEach(k => delete c.state[k]);
            if (gname) { c.state.mapGroup = gname; c.state.mapOrder = 1e6; if (hub) c.state.mapHub = true;
                if (cards.some(x => x !== c && x.state.mapGroup === gname && x.state.mapAny)) c.state.mapAny = true;
                if (cards.some(x => x !== c && x.state.mapGroup === gname && x.state.mapPath)) c.state.mapPath = true; tidy(cards, gname); }
            if (old && old !== gname) tidy(cards, old); };
        components.forEach((c, k) => { if (!cards.includes(c)) return;
            const w = container.querySelector(`[data-component-index="${k}"]`); if (!w) return;
            w.style.position = 'relative';
            const cg = c.state.mapGroup, cover = document.createElement('div');
            cover.className = 'jjnm-cover' + (cg ? ' in' : '') + (cg && cg === g ? ' cur' : '');
            if (cg) { cover.style.setProperty('--gc', col(cg));
                cover.innerHTML = `<span class="badge">${c.state.mapHub ? '●' : (c.state.mapPath ? '⋯' : '') + ((c.state.mapOrder || 0) + (cards.some(x => x.state.mapGroup === cg && x.state.mapHub) ? 0 : 1))}</span>`; }
            let held = null, longDone = false;
            cover.onpointerdown = e => { longDone = false; held = setTimeout(() => { longDone = true;
                // hold: this card becomes the middle of the group being made (joining it if it wasn't in)
                const gname = g || 'g' + Date.now().toString(36);
                if (g && isPath) { longDone = true; return; }      // a path has no middle
                if (c.state.mapHub && cg === gname) { delete c.state.mapHub; c.state.mapOrder = -1; tidy(cards, gname); }
                else { cards.forEach(x => { if (x.state.mapGroup === gname) delete x.state.mapHub; }); put(c, gname, true); }
                C.g = gname; if (navigator.vibrate) navigator.vibrate(15); redo(); }, 450); };
            cover.onpointerup = cover.onpointerleave = cover.onpointercancel = () => clearTimeout(held);
            cover.onclick = e => { e.stopPropagation(); if (longDone) return;
                if (!g) { if (cg) C.g = cg; else { C.g = 'g' + Date.now().toString(36); put(c, C.g); } }
                else if (cg === g) put(c, null);
                else put(c, g);
                redo(); };
            w.appendChild(cover); });
    }

    // in STANDARD: tapping scrolls to that card
    function renderStrip(container, components, opts) {
        if (opts && M.sKey && opts.key !== M.sKey) M.big = false;
        if (opts && opts.key && M.conn && M.conn.key !== opts.key) M.conn = null;
        css();
        if (opts && opts.onChange) { if (connect(container, components, opts.onChange, opts.key) === false) return; }   // BUILD: the strip only while connecting
        else M.conn = null;   // CONNECT is in BUILD only
        mini(container, components, opts && opts.key, opts && opts.free, (c, mid) => {
            const k = components.indexOf(c), el = container.querySelector(`[data-component-index="${k}"]`);
            if (el) window.scrollTo(0, Math.max(0, el.getBoundingClientRect().top + window.scrollY + el.offsetHeight / 2 - mid)); });
    }
    function waveOf(n, W, HT) {
        const pad = 12, H = (HT || SH) - 3 - (HT && HT > SH ? 22 : 0);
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
    // the sheet's road: top to bottom, rows across the width joined by round ends, as few rows as keep the stops
    // about 34px apart along it
    function waveBig(n, W, Hs) {
        // rows across the sheet joined by round ends; as many rows as put the stops about 56px apart (rows at
        // least 44px apart), the road centred in the sheet
        const build = C => { const py = 22, dy = C > 1 ? Math.min(90, (Hs - 2 * py) / (C - 1)) : 0, r = dy / 2, m = Math.max(24, r + 14), w = W - 2 * m;
            const y0 = (Hs - (C - 1) * dy) / 2; let d = `M ${m} ${y0}`;
            for (let k = 0; k < C; k++) { const y = y0 + k * dy, ltr = k % 2 === 0, xe = ltr ? m + w : m;
                d += ` L ${xe} ${y}`; if (k < C - 1) d += ` A ${r} ${r} 0 0 ${ltr ? 1 : 0} ${xe} ${y + dy}`; }
            return d; };
        let C = 1, best = 1e9;
        for (let c = 1; c <= 20; c++) { if (c > 1 && (Hs - 44) / (c - 1) < 44) break;
            const sc = Math.abs(measure(build(c)) / Math.max(1, n - 1) - 56); if (sc < best) { best = sc; C = c; } }
        const d = build(C), L = measure(d), e = 10, s = Array.from({ length: n }, (_, i) => n > 1 ? e + i * (L - 2 * e) / (n - 1) : L / 2);
        const pt = s.map(v => { const p = MEAS.firstChild.getPointAtLength(v); return { x: p.x, y: p.y }; });
        return { d, L, s, pt, gap: n > 1 ? (L - 2 * e) / (n - 1) : 40 };
    }
    // the app calls this before every draw; the map puts the grid back when it draws
    function off() { const b = document.body.style; b.backgroundImage = b.backgroundSize = b.backgroundPosition = ''; if (M.stripOff) { window.removeEventListener('scroll', M.stripOff); M.stripOff = null; } }

    window.GT50.NestMap = { render, renderSwitch, renderStrip, off };
})();
