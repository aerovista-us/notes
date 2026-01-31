// Standalone Notes App - Full-Screen Canvas with Floating Toolbars
// Based on home.html functionality

(function(){
  'use strict';

  // ============================================
  // Utilities
  // ============================================
  function toast(msg){
    const el = document.getElementById('toast');
    if(!el) return;
    el.textContent = msg;
    el.style.display = 'block';
    clearTimeout(el._t);
    el._t = setTimeout(()=> el.style.display='none', 1600);
  }

  function saveState(key, data){
    try{
      localStorage.setItem('notes_' + key, JSON.stringify(data));
      return true;
    }catch(e){
      console.warn('Failed to save state:', e);
      return false;
    }
  }

  function loadState(key, defaultValue){
    try{
      const raw = localStorage.getItem('notes_' + key);
      if(!raw) return defaultValue;
      return JSON.parse(raw);
    }catch(e){
      console.warn('Failed to load state:', e);
      return defaultValue;
    }
  }

  function bringToFront(node){
    const board = node.parentElement;
    if(!board) return;
    const zs = [...board.querySelectorAll('.note')].map(n=>parseInt(n.style.zIndex||'0',10));
    const top = zs.length ? Math.max(...zs) : 0;
    node.style.zIndex = String(top + 1);
  }

  function selectOnly(board, node){
    board.querySelectorAll('.selected').forEach(n=>n.classList.remove('selected'));
    if(node) node.classList.add('selected');
  }

  function selectToggle(board, node, additive){
    if(!additive) board.querySelectorAll('.selected').forEach(n=>n.classList.remove('selected'));
    if(node) node.classList.toggle('selected');
  }

  function selectedNodes(board){
    return [...board.querySelectorAll('.selected')];
  }

  // ============================================
  // History Manager (Undo/Redo)
  // ============================================
  function HistoryManager(key, opts){
    opts = opts || {};
    const h = { stack: [], idx: -1, max: opts.max || 60, applying: false };

    function push(state){
      if(h.applying) return;
      if(h.idx < h.stack.length - 1) h.stack = h.stack.slice(0, h.idx+1);
      h.stack.push(JSON.stringify(state));
      if(h.stack.length > h.max) h.stack.shift();
      h.idx = h.stack.length - 1;
    }

    function canUndo(){ return h.idx > 0; }
    function canRedo(){ return h.idx < h.stack.length - 1; }

    function undo(apply){
      if(!canUndo()) return false;
      h.idx--;
      h.applying = true;
      apply(JSON.parse(h.stack[h.idx]));
      h.applying = false;
      return true;
    }

    function redo(apply){
      if(!canRedo()) return false;
      h.idx++;
      h.applying = true;
      apply(JSON.parse(h.stack[h.idx]));
      h.applying = false;
      return true;
    }

    function peek(){
      if(h.idx < 0) return null;
      try{ return JSON.parse(h.stack[h.idx]); }catch(e){ return null; }
    }

    return { push, undo, redo, canUndo, canRedo, peek };
  }

  function bindUndoRedoShortcuts(applyUndo, applyRedo){
    window.addEventListener('keydown', (e)=>{
      const z = (e.key === 'z' || e.key === 'Z');
      const y = (e.key === 'y' || e.key === 'Y');
      if(!(e.ctrlKey || e.metaKey)) return;
      if(z && !e.shiftKey){
        e.preventDefault();
        applyUndo();
      } else if((z && e.shiftKey) || y){
        e.preventDefault();
        applyRedo();
      }
    });
  }

  // ============================================
  // Board Drop Handler
  // ============================================
  function enableBoardDrop(board, onDropItem){
    board.addEventListener('dragover', (e)=>{ e.preventDefault(); });
    board.addEventListener('drop', (e)=>{
      e.preventDefault();
      const raw = e.dataTransfer.getData('application/json') || e.dataTransfer.getData('text/plain');
      if(!raw) return;
      let obj=null;
      try{ obj = JSON.parse(raw); }catch(_){ return; }
      const rect = board.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      onDropItem(obj, x, y);
    });
  }

  // ============================================
  // Snap & Guides
  // ============================================
  function getBoardOverlay(board){
    let o = board.querySelector(':scope > ._overlay');
    if(!o){
      o = document.createElement('div');
      o.className = '_overlay';
      o.style.position = 'absolute';
      o.style.inset = '0';
      o.style.pointerEvents = 'none';
      o.style.zIndex = '9998';
      board.appendChild(o);
    }
    return o;
  }

  function clearGuides(board){
    const o = getBoardOverlay(board);
    o.querySelectorAll('.guide-line').forEach(n=>n.remove());
  }

  function showGuides(board, gx, gy){
    const o = getBoardOverlay(board);
    clearGuides(board);
    if(gx != null){
      const v = document.createElement('div');
      v.className = 'guide-line v';
      v.style.left = gx + 'px';
      o.appendChild(v);
    }
    if(gy != null){
      const h = document.createElement('div');
      h.className = 'guide-line h';
      h.style.top = gy + 'px';
      o.appendChild(h);
    }
  }

  function snap(value, grid){ return Math.round(value / grid) * grid; }

  let snapEnabled = true;
  function computeSnapAndGuides(board, node, x, y, opts){
    const snapOn = snapEnabled && !!opts.snap;
    const grid = opts.grid || 10;
    const tol = opts.tol || 6;

    let gx=null, gy=null;
    const rect = node.getBoundingClientRect();
    const brect = board.getBoundingClientRect();
    const w = rect.width;
    const h = rect.height;

    const others = [...board.querySelectorAll('.note')].filter(n => n !== node && !n.classList.contains('hidden'));
    const linesX = [];
    const linesY = [];
    others.forEach(n=>{
      const r = n.getBoundingClientRect();
      const lx = (parseFloat(n.style.left||'0'));
      const ly = (parseFloat(n.style.top||'0'));
      const rw = r.width;
      const rh = r.height;
      linesX.push(lx, lx + rw/2, lx + rw);
      linesY.push(ly, ly + rh/2, ly + rh);
    });

    const left = x;
    const cx = x + w/2;
    const right = x + w;
    const top = y;
    const cy = y + h/2;
    const bottom = y + h;

    function nearest(val, arr){
      let best=null, dist=1e9;
      for(const a of arr){
        const d = Math.abs(a - val);
        if(d < dist){ dist=d; best=a; }
      }
      return {best, dist};
    }

    const nxL = nearest(left, linesX);
    const nxC = nearest(cx, linesX);
    const nxR = nearest(right, linesX);

    if(nxL.best!=null && nxL.dist <= tol){ x = nxL.best; gx = nxL.best; }
    else if(nxC.best!=null && nxC.dist <= tol){ x = nxC.best - w/2; gx = nxC.best; }
    else if(nxR.best!=null && nxR.dist <= tol){ x = nxR.best - w; gx = nxR.best; }

    const nyT = nearest(top, linesY);
    const nyC = nearest(cy, linesY);
    const nyB = nearest(bottom, linesY);

    if(nyT.best!=null && nyT.dist <= tol){ y = nyT.best; gy = nyT.best; }
    else if(nyC.best!=null && nyC.dist <= tol){ y = nyC.best - h/2; gy = nyC.best; }
    else if(nyB.best!=null && nyB.dist <= tol){ y = nyB.best - h; gy = nyB.best; }

    if(snapOn){
      x = snap(x, grid);
      y = snap(y, grid);
      if(gx==null && (x % grid)==0) gx = null;
      if(gy==null && (y % grid)==0) gy = null;
    }

    return {x,y,gx,gy};
  }

  // ============================================
  // Lasso Selection
  // ============================================
  function enableLasso(board, opts){
    opts = opts || {};
    const wrap = board.parentElement;
    let lasso=null, start=null, active=false;

    function boardPoint(e){
      const r = board.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }

    board.addEventListener('pointerdown', (e)=>{
      if(e.button !== 0) return;
      if(e.target.closest('.note')) return;
      active = true;
      start = boardPoint(e);

      lasso = document.createElement('div');
      lasso.className = 'lasso';
      lasso.style.left = start.x + 'px';
      lasso.style.top  = start.y + 'px';
      lasso.style.width = '0px';
      lasso.style.height= '0px';
      getBoardOverlay(board).appendChild(lasso);

      if(!e.shiftKey) board.querySelectorAll('.selected').forEach(n=>n.classList.remove('selected'));
      board.setPointerCapture(e.pointerId);

      const onMove = (ev)=>{
        if(!active) return;
        const p = boardPoint(ev);
        const x = Math.min(start.x, p.x);
        const y = Math.min(start.y, p.y);
        const w = Math.abs(p.x - start.x);
        const h = Math.abs(p.y - start.y);
        lasso.style.left = x + 'px';
        lasso.style.top = y + 'px';
        lasso.style.width = w + 'px';
        lasso.style.height = h + 'px';
      };
      const onUp = (ev)=>{
        if(!active) return;
        active=false;
        board.releasePointerCapture(ev.pointerId);
        const lr = lasso.getBoundingClientRect();
        const br = board.getBoundingClientRect();
        const rect = {left: lr.left, top: lr.top, right: lr.right, bottom: lr.bottom};
        [...board.querySelectorAll('.note')].forEach(n=>{
          if(n.classList.contains('hidden')) return;
          const nr = n.getBoundingClientRect();
          const nrect = {left: nr.left, top: nr.top, right: nr.right, bottom: nr.bottom};
          if(rect.left <= nrect.right && rect.right >= nrect.left && rect.top <= nrect.bottom && rect.bottom >= nrect.top){
            n.classList.add('selected');
          }
        });
        lasso.remove();
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
  }

  // ============================================
  // Group Resize
  // ============================================
  function groupResize(nodes, leader, newW, newH, minW, minH){
    const lw = leader._origW;
    const lh = leader._origH;
    const dw = newW - lw;
    const dh = newH - lh;
    nodes.forEach(n=>{
      const ow = n._origW;
      const oh = n._origH;
      const w = Math.max(minW, ow + dw);
      const h = Math.max(minH, oh + dh);
      n.style.width = w + 'px';
      n.style.height= h + 'px';
    });
  }

  // ============================================
  // Dock Window Manager
  // ============================================
  let dockLockEnabled = false;
  const defaultDockPositions = {
    dockTemplates: { left: 18, top: 50, width: 280, height: 400 },
    dockTools: { left: null, right: 18, top: 50, width: 240, height: 300 },
    dockLayers: { left: null, right: 18, top: 360, width: 240, height: 300 }
  };

  function enableDockWindows(){
    const windows = document.querySelectorAll('.dockwin');
    const saved = loadState('dockPositions', {});
    const lockState = loadState('dockLock', false);
    dockLockEnabled = lockState;

    windows.forEach(win => {
      const dockId = win.dataset.dock;
      const savedPos = saved[dockId] || defaultDockPositions[dockId] || {};
      
      // Apply saved position
      if(savedPos.left !== undefined && savedPos.left !== null) win.style.left = savedPos.left + 'px';
      if(savedPos.right !== undefined && savedPos.right !== null) win.style.right = savedPos.right + 'px';
      if(savedPos.top !== undefined && savedPos.top !== null) win.style.top = savedPos.top + 'px';
      if(savedPos.bottom !== undefined && savedPos.bottom !== null) win.style.bottom = savedPos.bottom + 'px';
      if(savedPos.width) win.style.width = savedPos.width + 'px';
      if(savedPos.height) win.style.height = savedPos.height + 'px';
      if(savedPos.minimized) win.classList.add('minimized');
      if(savedPos.hidden) win.classList.add('hidden');

      // Drag handler
      const bar = win.querySelector('.dockbar');
      if(bar && !dockLockEnabled){
        let dragging = false;
        let startX = 0, startY = 0, startLeft = 0, startTop = 0;

        bar.addEventListener('pointerdown', (e)=>{
          if(e.target.closest('.dockbtn')) return;
          dragging = true;
          const rect = win.getBoundingClientRect();
          startX = e.clientX;
          startY = e.clientY;
          startLeft = rect.left;
          startTop = rect.top;
          win.style.right = 'auto';
          win.style.bottom = 'auto';
          win.style.left = startLeft + 'px';
          win.style.top = startTop + 'px';
          win.style.zIndex = '6000';
        });

        window.addEventListener('pointermove', (e)=>{
          if(!dragging) return;
          const dx = e.clientX - startX;
          const dy = e.clientY - startY;
          win.style.left = (startLeft + dx) + 'px';
          win.style.top = (startTop + dy) + 'px';
        });

        window.addEventListener('pointerup', ()=>{
          if(dragging){
            dragging = false;
            saveDockPositions();
          }
        });
      }

      // Resize handler
      const resize = win.querySelector('.dockresize');
      if(resize && !dockLockEnabled){
        let resizing = false;
        let startX = 0, startY = 0, startW = 0, startH = 0;

        resize.addEventListener('pointerdown', (e)=>{
          e.preventDefault();
          resizing = true;
          const rect = win.getBoundingClientRect();
          startX = e.clientX;
          startY = e.clientY;
          startW = rect.width;
          startH = rect.height;
        });

        window.addEventListener('pointermove', (e)=>{
          if(!resizing) return;
          const dw = e.clientX - startX;
          const dh = e.clientY - startY;
          const newW = Math.max(240, startW + dw);
          const newH = Math.max(180, startH + dh);
          win.style.width = newW + 'px';
          win.style.height = newH + 'px';
        });

        window.addEventListener('pointerup', ()=>{
          if(resizing){
            resizing = false;
            saveDockPositions();
          }
        });
      }

      // Minimize/Close buttons
      win.querySelectorAll('.dockbtn').forEach(btn => {
        btn.addEventListener('click', (e)=>{
          e.stopPropagation();
          const action = btn.dataset.action;
          if(action === 'minimize'){
            win.classList.toggle('minimized');
            saveDockPositions();
          } else if(action === 'close'){
            win.classList.add('hidden');
            saveDockPositions();
          }
        });
      });
    });

    // Update lock state
    document.querySelectorAll('.dockwin').forEach(win => {
      win.classList.toggle('locked', dockLockEnabled);
    });
  }

  function saveDockPositions(){
    const positions = {};
    document.querySelectorAll('.dockwin').forEach(win => {
      const dockId = win.dataset.dock;
      const rect = win.getBoundingClientRect();
      positions[dockId] = {
        left: win.style.left ? parseFloat(win.style.left) : null,
        right: win.style.right && win.style.right !== 'auto' ? parseFloat(win.style.right) : null,
        top: win.style.top ? parseFloat(win.style.top) : null,
        bottom: win.style.bottom && win.style.bottom !== 'auto' ? parseFloat(win.style.bottom) : null,
        width: rect.width,
        height: rect.height,
        minimized: win.classList.contains('minimized'),
        hidden: win.classList.contains('hidden')
      };
    });
    saveState('dockPositions', positions);
  }

  function toggleDockLock(){
    dockLockEnabled = !dockLockEnabled;
    saveState('dockLock', dockLockEnabled);
    document.querySelectorAll('.dockwin').forEach(win => {
      win.classList.toggle('locked', dockLockEnabled);
    });
    const check = document.getElementById('dockLockCheck');
    if(check) check.classList.toggle('visible', dockLockEnabled);
    toast(dockLockEnabled ? 'Dock lock enabled' : 'Dock lock disabled');
  }

  function showAllToolbars(){
    document.querySelectorAll('.dockwin.hidden').forEach(win => {
      win.classList.remove('hidden');
    });
    saveDockPositions();
    toast('All toolbars shown');
  }

  // ============================================
  // Menu Bar
  // ============================================
  function initMenuBar(){
    const menuItems = document.querySelectorAll('.menu-item');
    menuItems.forEach(item => {
      item.addEventListener('click', (e)=>{
        e.stopPropagation();
        const wasActive = item.classList.contains('active');
        menuItems.forEach(m => m.classList.remove('active'));
        if(!wasActive) item.classList.add('active');
      });
    });

    document.addEventListener('click', (e)=>{
      if(!e.target.closest('.menu-item')){
        menuItems.forEach(m => m.classList.remove('active'));
      }
    });

    // Menu actions
    document.querySelectorAll('.menu-option').forEach(opt => {
      opt.addEventListener('click', (e)=>{
        e.stopPropagation();
        const action = opt.dataset.action;
        handleMenuAction(action);
        menuItems.forEach(m => m.classList.remove('active'));
      });
    });
  }

  function handleMenuAction(action){
    switch(action){
      case 'new':
        if(confirm('Create new board? Current notes will be cleared.')){
          board.innerHTML = '';
          pushHistoryDebounced();
          toast('New board');
        }
        break;
      case 'save':
        pushHistory();
        toast('Saved');
        break;
      case 'clear':
        if(confirm('Clear all notes?')){
          board.innerHTML = '';
          pushHistoryDebounced();
          toast('Cleared');
        }
        break;
      case 'export':
        const data = exportBoard();
        const json = JSON.stringify(data, null, 2);
        const blob = new Blob([json], {type: 'application/json'});
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'notes-export.json';
        a.click();
        URL.revokeObjectURL(url);
        toast('Exported');
        break;
      case 'import':
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json';
        input.onchange = (e)=>{
          const file = e.target.files[0];
          if(!file) return;
          const reader = new FileReader();
          reader.onload = (ev)=>{
            try{
              const data = JSON.parse(ev.target.result);
              applyState(data);
              hist.push(data);
              saveState('board', data);
              refreshUndoRedo();
              renderLayers();
              toast('Imported');
            }catch(err){
              toast('Import failed: ' + err.message);
            }
          };
          reader.readAsText(file);
        };
        input.click();
        break;
      case 'undo':
        doUndo();
        break;
      case 'redo':
        doRedo();
        break;
      case 'delete':
        const sels = selectedNodes(board).filter(n=>n.classList.contains('note'));
        if(sels.length){
          sels.forEach(n=>n.remove());
          pushHistoryDebounced();
          toast('Deleted');
        }
        break;
      case 'selectAll':
        board.querySelectorAll('.note').forEach(n=>n.classList.add('selected'));
        toast('Selected all');
        break;
      case 'snapToggle':
        snapEnabled = !snapEnabled;
        saveState('snapEnabled', snapEnabled);
        const snapCheck = document.getElementById('snapCheck');
        if(snapCheck) snapCheck.classList.toggle('visible', snapEnabled);
        toast(snapEnabled ? 'Snap to grid enabled' : 'Snap to grid disabled');
        break;
      case 'dockLock':
        toggleDockLock();
        break;
      case 'showAllToolbars':
        showAllToolbars();
        break;
      case 'shortcuts':
        alert('Keyboard Shortcuts:\n\nCtrl+N - New\nCtrl+S - Save\nCtrl+Z - Undo\nCtrl+Y - Redo\nCtrl+X - Cut\nCtrl+C - Copy\nCtrl+V - Paste\nCtrl+A - Select All\nDel - Delete\nEsc - Deselect\nShift+Click - Multi-select');
        break;
      case 'about':
        showAboutModal();
        break;
    }
  }

  // ============================================
  // Layers List
  // ============================================
  function renderLayers(){
    const layersList = document.getElementById('layersList');
    if(!layersList) return;
    const notes = [...board.querySelectorAll('.note')];
    if(notes.length === 0){
      layersList.innerHTML = '<div style="padding:20px;text-align:center;color:var(--muted);font-size:12px">No notes yet</div>';
      return;
    }
    layersList.innerHTML = notes.map((note, idx) => {
      const title = note.querySelector('.head strong')?.textContent || 'Note';
      const color = (note.className.match(/\b(yellow|pink|blue|green|purple)\b/)||['','yellow'])[1];
      const isSelected = note.classList.contains('selected');
      return `
        <div class="layer-row ${isSelected ? 'active' : ''}" data-note-id="${note.dataset.id}">
          <span class="tag">${notes.length - idx}</span>
          <span class="name">${title}</span>
          <span class="chip" style="font-size:10px">${color}</span>
        </div>
      `;
    }).join('');
    layersList.querySelectorAll('.layer-row').forEach(row => {
      row.addEventListener('click', ()=>{
        const noteId = row.dataset.noteId;
        const note = board.querySelector(`.note[data-id="${noteId}"]`);
        if(note){
          selectOnly(board, note);
          bringToFront(note);
          renderLayers();
        }
      });
    });
  }

  // ============================================
  // Context Menu System
  // ============================================
  let contextMenu = null;

  function createContextMenu(){
    if(contextMenu) return contextMenu;
    contextMenu = document.createElement('div');
    contextMenu.className = 'context-menu';
    contextMenu.id = 'globalContextMenu';
    document.body.appendChild(contextMenu);
    return contextMenu;
  }

  function showContextMenu(x, y, items){
    const menu = createContextMenu();
    menu.innerHTML = '';
    
    items.forEach(item => {
      if(item === '---'){
        const div = document.createElement('div');
        div.className = 'context-menu-divider';
        menu.appendChild(div);
      }else{
        const div = document.createElement('div');
        div.className = `context-menu-item${item.disabled ? ' disabled' : ''}`;
        div.textContent = item.label || item;
        if(item.shortcut){
          const kbd = document.createElement('span');
          kbd.className = 'kbd';
          kbd.textContent = item.shortcut;
          div.appendChild(kbd);
        }
        if(!item.disabled && item.action){
          div.addEventListener('click', (e) => {
            e.stopPropagation();
            item.action();
            hideContextMenu();
          });
        }
        menu.appendChild(div);
      }
    });

    menu.classList.add('visible');
    
    // Position menu
    const rect = menu.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    
    let left = x;
    let top = y;
    
    // Adjust if menu would go off screen
    if(left + rect.width > viewportWidth){
      left = viewportWidth - rect.width - 10;
    }
    if(top + rect.height > viewportHeight){
      top = viewportHeight - rect.height - 10;
    }
    if(left < 0) left = 10;
    if(top < 0) top = 10;
    
    menu.style.left = left + 'px';
    menu.style.top = top + 'px';
  }

  function hideContextMenu(){
    if(contextMenu){
      contextMenu.classList.remove('visible');
    }
  }

  function enableContextMenu(element, getMenuItems){
    if(!element || typeof getMenuItems !== 'function') return;
    
    element.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      
      const items = getMenuItems(e);
      if(items && items.length > 0){
        showContextMenu(e.clientX, e.clientY, items);
      }
    });
  }

  // Close context menu on click outside or escape
  document.addEventListener('click', hideContextMenu);
  document.addEventListener('keydown', (e) => {
    if(e.key === 'Escape'){
      hideContextMenu();
      hideAboutModal();
    }
  });

  // ============================================
  // About Modal
  // ============================================
  function showAboutModal(){
    const modal = document.getElementById('aboutModal');
    if(modal){
      modal.classList.add('visible');
    }
  }

  function hideAboutModal(){
    const modal = document.getElementById('aboutModal');
    if(modal){
      modal.classList.remove('visible');
    }
  }

  // Initialize modal handlers (called from main DOMContentLoaded)
  function initAboutModal(){
    const modal = document.getElementById('aboutModal');
    const closeBtn = document.getElementById('aboutModalClose');
    
    if(closeBtn){
      closeBtn.addEventListener('click', hideAboutModal);
    }
    
    if(modal){
      modal.addEventListener('click', (e)=>{
        if(e.target === modal){
          hideAboutModal();
        }
      });
    }
  }

  // ============================================
  // Image Drop Handler
  // ============================================
  function addImageToNote(note, imageFile){
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = document.createElement('img');
      img.src = e.target.result;
      img.style.width = '100%';
      img.style.height = '100%';
      img.style.objectFit = 'cover';
      
      const body = note.querySelector('.body');
      const existingText = body.textContent || '';
      
      // Check if note already has image
      if(note.classList.contains('has-image')){
        const existingImg = body.querySelector('img');
        if(existingImg) existingImg.remove();
      }
      
      note.classList.add('has-image');
      
      // Create wrapper structure
      body.innerHTML = '';
      body.appendChild(img);
      
      if(existingText){
        const textDiv = document.createElement('div');
        textDiv.className = 'body-text';
        textDiv.contentEditable = 'true';
        textDiv.textContent = existingText;
        body.appendChild(textDiv);
        
        textDiv.addEventListener('input', ()=>{
          pushHistoryDebounced();
          renderLayers();
        });
      } else {
        const textDiv = document.createElement('div');
        textDiv.className = 'body-text';
        textDiv.contentEditable = 'true';
        textDiv.textContent = '';
        body.appendChild(textDiv);
        
        textDiv.addEventListener('input', ()=>{
          pushHistoryDebounced();
          renderLayers();
        });
      }
      
      pushHistoryDebounced();
      renderLayers();
      toast('Image added');
    };
    reader.readAsDataURL(imageFile);
  }

  function handleImageDrop(e, targetNote){
    e.preventDefault();
    e.stopPropagation();
    
    const files = e.dataTransfer.files;
    if(files.length === 0) return;
    
    const imageFile = Array.from(files).find(f => f.type.startsWith('image/'));
    if(!imageFile){
      toast('Please drop an image file');
      return;
    }
    
    if(targetNote){
      addImageToNote(targetNote, imageFile);
    } else {
      // Create new note with image
      const rect = board.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const n = makeNote({ color:'yellow', title:'Image Note', text:'', x, y });
      bringToFront(n);
      board.appendChild(n);
      addImageToNote(n, imageFile);
      pushHistoryDebounced();
      renderLayers();
    }
  }

  // ============================================
  // Main App
  // ============================================
  let board, hist, pushHistoryDebounced, doUndo, doRedo, refreshUndoRedo, exportBoard, applyState, pushHistory;

  document.addEventListener('DOMContentLoaded', ()=>{
    board = document.getElementById('board');

    // Load snap state
    snapEnabled = loadState('snapEnabled', true);
    const snapCheck = document.getElementById('snapCheck');
    if(snapCheck) snapCheck.classList.toggle('visible', snapEnabled);

    // Lasso select
    enableLasso(board);

    const undoBtn = document.getElementById('undoBtn');
    const redoBtn = document.getElementById('redoBtn');

    // History
    hist = HistoryManager('notes', {max: 80});
    exportBoard = function(){
      const items = [...board.querySelectorAll('.note')].map(n=>{
        const body = n.querySelector('.body');
        const img = body.querySelector('img');
        const textDiv = body.querySelector('.body-text');
        return {
          id: n.dataset.id,
          color: (n.className.match(/\b(yellow|pink|blue|green|purple)\b/)||['','yellow'])[1],
          title: n.querySelector('.head strong')?.textContent || 'Note',
          text: textDiv ? textDiv.textContent : (img ? '' : body.textContent),
          image: img ? img.src : null,
          x: parseFloat(n.style.left||'0'),
          y: parseFloat(n.style.top||'0'),
          w: parseFloat(n.style.width||'220'),
          h: parseFloat(n.style.height||'170'),
          z: parseInt(n.style.zIndex||'0',10)
        };
      });
      return { v:4, items };
    };
    applyState = function(data){
      board.innerHTML = '';
      (data.items||[]).forEach(it=>{
        const note = makeNote(it);
        if(it.image){
          const body = note.querySelector('.body');
          const img = document.createElement('img');
          img.src = it.image;
          img.style.width = '100%';
          img.style.height = '100%';
          img.style.objectFit = 'cover';
          note.classList.add('has-image');
          body.innerHTML = '';
          body.appendChild(img);
          if(it.text){
            const textDiv = document.createElement('div');
            textDiv.className = 'body-text';
            textDiv.contentEditable = 'true';
            textDiv.textContent = it.text;
            body.appendChild(textDiv);
            textDiv.addEventListener('input', ()=>{
              pushHistoryDebounced();
              renderLayers();
            });
          } else {
            const textDiv = document.createElement('div');
            textDiv.className = 'body-text';
            textDiv.contentEditable = 'true';
            body.appendChild(textDiv);
            textDiv.addEventListener('input', ()=>{
              pushHistoryDebounced();
              renderLayers();
            });
          }
        }
        board.appendChild(note);
      });
      renderLayers();
    };
    pushHistory = function(){
      const snap = exportBoard();
      hist.push(snap);
      saveState('board', snap);
      refreshUndoRedo();
      renderLayers();
    };
    let pushTimer=null;
    pushHistoryDebounced = function(){
      clearTimeout(pushTimer);
      pushTimer=setTimeout(pushHistory, 200);
    };
    refreshUndoRedo = function(){
      if(undoBtn) undoBtn.disabled = !hist.canUndo();
      if(redoBtn) redoBtn.disabled = !hist.canRedo();
    };
    doUndo = function(){
      const ok = hist.undo(applyState);
      if(ok){ toast('Undo'); refreshUndoRedo(); saveState('board', exportBoard()); }
    };
    doRedo = function(){
      const ok = hist.redo(applyState);
      if(ok){ toast('Redo'); refreshUndoRedo(); saveState('board', exportBoard()); }
    };
    if(undoBtn) undoBtn.addEventListener('click', doUndo);
    if(redoBtn) redoBtn.addEventListener('click', doRedo);
    bindUndoRedoShortcuts(doUndo, doRedo);

    // Drag template items into board
    document.querySelectorAll('[data-template]').forEach(item=>{
      item.addEventListener('dragstart', (e)=>{
        e.dataTransfer.setData('application/json', item.getAttribute('data-template'));
      });
    });

    function makeNote(opts){
      const id = opts.id || ('n_' + Math.random().toString(16).slice(2));
      const color = opts.color || 'yellow';
      const x = opts.x ?? 40;
      const y = opts.y ?? 40;
      const w = opts.w ?? 220;
      const h = opts.h ?? 170;
      const title = opts.title || 'Note';
      const text  = opts.text || '';

      const n = document.createElement('div');
      n.className = `note ${color}`;
      n.dataset.id = id;
      n.style.left = x+'px';
      n.style.top  = y+'px';
      n.style.width = w+'px';
      n.style.height = h+'px';
      n.style.zIndex = String(opts.z||10);

      n.innerHTML = `
        <div class="head">
          <strong>${title}</strong>
          <div style="display:flex;gap:8px;align-items:center">
            <span class="chip">${color}</span>
            <button class="iconbtn" title="delete">×</button>
          </div>
        </div>
        <div class="body" contenteditable="true"></div>
        <div class="resizer" title="resize"></div>
      `;
      n.querySelector('.body').textContent = text;

      // Group move
      (function attachDragGroup(){
        const handle = n.querySelector('.head');
        let startX=0,startY=0, leaderOX=0, leaderOY=0;
        let group=null, dragging=false;

        const onMove=(e)=>{
          if(!dragging) return;
          const dx = e.clientX - startX;
          const dy = e.clientY - startY;

          let x = leaderOX + dx;
          let y = leaderOY + dy;
          const out = computeSnapAndGuides(board, n, x, y, {snap:true, grid:10, tol:6});
          x = out.x; y = out.y;
          showGuides(board, out.gx, out.gy);

          const ldx = x - leaderOX;
          const ldy = y - leaderOY;
          group.forEach(g=>{
            g.node.style.left = (g.ox + ldx) + 'px';
            g.node.style.top  = (g.oy + ldy) + 'px';
          });
        };
        const onUp=()=>{
          if(!dragging) return;
          dragging=false;
          clearGuides(board);
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          pushHistoryDebounced();
          renderLayers();
        };

        handle.addEventListener('pointerdown',(e)=>{
          e.preventDefault();
          dragging=true;
          bringToFront(n);
          selectToggle(board, n, e.shiftKey);

          const sel = selectedNodes(board).filter(x=>x.classList.contains('note'));
          const moving = sel.includes(n) ? sel : [n];
          group = moving.map(node=>({
            node,
            ox: parseFloat(node.style.left||'0'),
            oy: parseFloat(node.style.top||'0')
          }));

          startX=e.clientX; startY=e.clientY;
          leaderOX=parseFloat(n.style.left||'0');
          leaderOY=parseFloat(n.style.top||'0');

          window.addEventListener('pointermove', onMove);
          window.addEventListener('pointerup', onUp);
        });
      })();

      // Group resize
      (function attachResizeGroup(){
        const resizer = n.querySelector('.resizer');
        let startX=0,startY=0,origW=0,origH=0,resizing=false, group=null;
        const onMove=(e)=>{
          if(!resizing) return;
          const dx=e.clientX-startX;
          const dy=e.clientY-startY;
          let w = Math.max(160, origW + dx);
          let h = Math.max(120, origH + dy);
          w = Math.round(w/10)*10;
          h = Math.round(h/10)*10;
          if(group && group.length>1){
            groupResize(group, n, w, h, 160, 120);
          }else{
            n.style.width = w+'px';
            n.style.height= h+'px';
          }
        };
        const onUp=()=>{
          if(!resizing) return;
          resizing=false;
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          pushHistoryDebounced();
        };
        resizer.addEventListener('pointerdown',(e)=>{
          e.preventDefault();
          resizing=true;
          startX=e.clientX; startY=e.clientY;
          origW=n.getBoundingClientRect().width;
          origH=n.getBoundingClientRect().height;
          const sel = selectedNodes(board).filter(x=>x.classList.contains('note'));
          const moving = (sel.includes(n) ? sel : [n]);
          group = moving;
          group.forEach(node=>{
            node._origW = node.getBoundingClientRect().width;
            node._origH = node.getBoundingClientRect().height;
          });
          n._origW = origW; n._origH = origH;
          window.addEventListener('pointermove', onMove);
          window.addEventListener('pointerup', onUp);
        });
      })();
      n.addEventListener('pointerdown', (e)=> {
        selectToggle(board, n, e.shiftKey);
        renderLayers();
      });

      const body = n.querySelector('.body');
      
      // Set up input handlers
      if(body.querySelector('.body-text')){
        body.querySelector('.body-text').addEventListener('input', ()=>{
          pushHistoryDebounced();
          renderLayers();
        });
      } else {
        body.addEventListener('input', ()=>{
          pushHistoryDebounced();
          renderLayers();
        });
      }

      // Image drop on note
      body.addEventListener('dragover', (e)=>{
        e.preventDefault();
        e.stopPropagation();
        body.style.outline = '2px dashed rgba(255,79,216,.50)';
      });
      body.addEventListener('dragleave', (e)=>{
        body.style.outline = '';
      });
      body.addEventListener('drop', (e)=>{
        body.style.outline = '';
        handleImageDrop(e, n);
      });

      n.querySelector('.iconbtn').addEventListener('click', (e)=>{
        e.stopPropagation();
        n.remove();
        pushHistoryDebounced();
        renderLayers();
        toast('Deleted');
      });

      return n;
    }

    // Board drop: note templates and image files
    enableBoardDrop(board, (obj,x,y)=>{
      if(obj.type !== 'note') return;
      const n = makeNote({ ...obj, x, y });
      bringToFront(n);
      board.appendChild(n);
      pushHistoryDebounced();
      renderLayers();
      toast('Added note');
    });

    // Image file drop on board
    board.addEventListener('dragover', (e)=>{
      e.preventDefault();
      e.stopPropagation();
    });
    board.addEventListener('drop', (e)=>{
      const files = e.dataTransfer.files;
      if(files.length > 0 && Array.from(files).some(f => f.type.startsWith('image/'))){
        handleImageDrop(e, null);
      }
    });

    document.getElementById('newNoteBtn').addEventListener('click', ()=>{
      const n = makeNote({ color:'yellow', title:'Note', text:'', x: 60, y: 60 });
      bringToFront(n);
      board.appendChild(n);
      pushHistoryDebounced();
      renderLayers();
      toast('New note');
    });

    document.getElementById('saveBoardBtn').addEventListener('click', ()=>{
      pushHistory();
      toast('Saved');
    });

    document.getElementById('clearBoardBtn').addEventListener('click', ()=>{
      if(confirm('Clear all notes?')){
        board.innerHTML = '';
        pushHistoryDebounced();
        renderLayers();
        toast('Cleared');
      }
    });

    // Keyboard delete supports multi-select
    window.addEventListener('keydown', (e)=>{
      if(e.key === 'Escape'){
        board.querySelectorAll('.selected').forEach(n=>n.classList.remove('selected'));
        renderLayers();
        return;
      }
      if(e.key !== 'Delete' && e.key !== 'Backspace') return;
      const sels = selectedNodes(board).filter(n=>n.classList.contains('note'));
      if(sels.length){
        sels.forEach(n=>n.remove());
        pushHistoryDebounced();
        renderLayers();
        toast('Deleted');
      }
    });

    // Keyboard shortcuts
    window.addEventListener('keydown', (e)=>{
      if(e.ctrlKey || e.metaKey){
        if(e.key === 's'){
          e.preventDefault();
          pushHistory();
          toast('Saved');
        } else if(e.key === 'n'){
          e.preventDefault();
          handleMenuAction('new');
        } else if(e.key === 'a'){
          e.preventDefault();
          handleMenuAction('selectAll');
        }
      }
    });

    // Init from storage and seed history
    (function init(){
      const stored = loadState('board', null);
      if(stored){
        applyState(stored);
        hist.push(stored);
      }else{
        const initState = exportBoard();
        hist.push(initState);
        saveState('board', initState);
      }
      refreshUndoRedo();
      renderLayers();
    })();

    // Initialize dock windows and menu bar
    enableDockWindows();
    initMenuBar();
    initAboutModal();

    // Enable context menus
    // Board context menu
    enableContextMenu(board, (e) => {
      const note = e.target.closest('.note');
      if(note){
        const items = [
          { label: 'Cut', shortcut: 'Ctrl+X', action: () => {
            // TODO: Implement cut
            toast('Cut (coming soon)');
          }},
          { label: 'Copy', shortcut: 'Ctrl+C', action: () => {
            // TODO: Implement copy
            toast('Copy (coming soon)');
          }},
          { label: 'Duplicate', action: () => {
            const rect = note.getBoundingClientRect();
            const boardRect = board.getBoundingClientRect();
            const newNote = makeNote({
              id: 'n_' + Math.random().toString(16).slice(2),
              color: (note.className.match(/\b(yellow|pink|blue|green|purple)\b/)||['','yellow'])[1],
              title: note.querySelector('.head strong')?.textContent || 'Note',
              text: note.querySelector('.body-text')?.textContent || note.querySelector('.body')?.textContent || '',
              image: note.querySelector('.body img')?.src || null,
              x: parseFloat(note.style.left||'0') + 20,
              y: parseFloat(note.style.top||'0') + 20,
              w: parseFloat(note.style.width||'220'),
              h: parseFloat(note.style.height||'170'),
              z: parseInt(note.style.zIndex||'0',10) + 1
            });
            if(note.querySelector('.body img')){
              const img = document.createElement('img');
              img.src = note.querySelector('.body img').src;
              img.style.width = '100%';
              img.style.height = '100%';
              img.style.objectFit = 'cover';
              const body = newNote.querySelector('.body');
              const textDiv = body.querySelector('.body-text');
              if(textDiv){
                body.innerHTML = '';
                body.appendChild(img);
                body.appendChild(textDiv);
                newNote.classList.add('has-image');
              }
            }
            bringToFront(newNote);
            board.appendChild(newNote);
            pushHistoryDebounced();
            renderLayers();
            toast('Duplicated');
          }},
          '---',
          { label: 'Delete', shortcut: 'Del', action: () => {
            note.remove();
            pushHistoryDebounced();
            renderLayers();
            toast('Deleted');
          }},
          '---',
          { label: 'Remove Image', disabled: !note.classList.contains('has-image'), action: () => {
            const body = note.querySelector('.body');
            const img = body.querySelector('img');
            const textDiv = body.querySelector('.body-text');
            if(img){
              img.remove();
              note.classList.remove('has-image');
              if(textDiv){
                body.innerHTML = '';
                body.contentEditable = 'true';
                body.textContent = textDiv.textContent;
                body.addEventListener('input', ()=>{
                  pushHistoryDebounced();
                  renderLayers();
                });
              }
              pushHistoryDebounced();
              renderLayers();
              toast('Image removed');
            }
          }},
          { label: 'Bring to Front', action: () => {
            bringToFront(note);
            pushHistoryDebounced();
            renderLayers();
            toast('Brought to front');
          }}
        ];
        return items;
      }
      // Empty board context menu
      return [
        { label: 'Paste', shortcut: 'Ctrl+V', action: () => {
          // TODO: Implement paste
          toast('Paste (coming soon)');
        }},
        '---',
        { label: 'New Note', shortcut: 'Ctrl+N', action: () => {
          const rect = board.getBoundingClientRect();
          const x = e.clientX - rect.left;
          const y = e.clientY - rect.top;
          const n = makeNote({ color:'yellow', title:'Note', text:'', x, y });
          bringToFront(n);
          board.appendChild(n);
          pushHistoryDebounced();
          renderLayers();
          toast('New note');
        }}
      ];
    });

    // Templates list context menu
    const templatesList = document.getElementById('templatesList');
    if(templatesList){
      enableContextMenu(templatesList, (e) => {
        const item = e.target.closest('.item');
        if(!item) return [];
        
        return [
          { label: 'Add to Canvas', action: () => {
            const data = item.getAttribute('data-template');
            if(data){
              try{
                const obj = JSON.parse(data);
                const rect = board.getBoundingClientRect();
                const n = makeNote({ ...obj, x: 200, y: 200 });
                bringToFront(n);
                board.appendChild(n);
                pushHistoryDebounced();
                renderLayers();
                toast('Added');
              }catch(e){}
            }
          }}
        ];
      });
    }
  });
})();
