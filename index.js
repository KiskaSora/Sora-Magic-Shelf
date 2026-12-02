// Sora Magic Shelf
(() => {
    'use strict';
    const KEY = 'sora_magic_shelf';
    const BASE = [
        { id:'story', name:'История и память', icon:'fa-book-open' },
        { id:'love', name:'Отношения и сюжет', icon:'fa-heart' },
        { id:'looks', name:'Внешность и одежда', icon:'fa-shirt' },
        { id:'tools', name:'Инструменты', icon:'fa-wrench' },
    ];
    const ICONS = ['fa-folder','fa-book-open','fa-heart','fa-shirt','fa-wrench','fa-star','fa-wand-magic-sparkles','fa-image','fa-clock','fa-gamepad','fa-feather','fa-moon'];
    const OTHER = 'uncategorized';
    let settings, ctx, panel, menu, rows = [], openGroup = '', view = 'home', editingKey = '', editingGroup = '';
    let wand, closeObserver, pendingOpen, settingsToggle, status;
    const el = (tag, cls, value) => {
        const n = document.createElement(tag);
        if (cls) n.className = cls;
        if (value !== undefined) n.textContent = value;
        return n;
    };
    const clean = (x, max=100) => typeof x === 'string' ? x.trim().slice(0,max) : '';
    const isObject = x => x && typeof x === 'object' && !Array.isArray(x);
    function initSettings() {
        ctx = window.SillyTavern?.getContext?.();
        if (!ctx?.extensionSettings || typeof ctx.saveSettingsDebounced !== 'function') return false;
        let s = ctx.extensionSettings[KEY];
        if (!isObject(s)) s = ctx.extensionSettings[KEY] = {};
        if (typeof s.enabled !== 'boolean') s.enabled = true;
        if (!Array.isArray(s.groups)) s.groups = BASE.map(g => ({...g}));
        const ids = new Set([OTHER]);
        s.groups = s.groups.filter(g => isObject(g) && clean(g.id,80) && clean(g.name,60) && !ids.has(g.id) && ids.add(g.id)).slice(0,40)
            .map(g => ({id:clean(g.id,80),name:clean(g.name,60),icon:ICONS.includes(g.icon) ? g.icon : 'fa-folder'}));
        if (!isObject(s.items)) s.items = {};
        if (!Array.isArray(s.order)) s.order = [];
        s.order = [...new Set(s.order.filter(k => typeof k === 'string'))].slice(0,1000);
        settings = s;
        return true;
    }
    function save() { ctx.saveSettingsDebounced(); }
    function icon(name, cls='') {
        const n = el('i', `fa-solid ${name} ${cls}`);
        n.setAttribute('aria-hidden','true'); return n;
    }
    function button(label, fn, opts={}) {
        const n = el('button', `sms-button${opts.cls?' '+opts.cls:''}`); n.type='button';
        if (opts.icon) n.append(icon(opts.icon));
        if (label) n.append(el('span','sms-text',label));
        if (opts.title) { n.title=opts.title; n.setAttribute('aria-label',opts.title); }
        n.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); fn(e); });
        return n;
    }
    function visible(n) {
        if (!(n instanceof HTMLElement) || !n.isConnected || n.hidden) return false;
        const s = getComputedStyle(n);
        return s.display !== 'none' && s.visibility !== 'hidden' && n.getClientRects().length > 0;
    }
    function labelOf(n) {
        const explicit = clean(n.getAttribute('aria-label'));
        if (explicit) return explicit;
        // Text nodes only: exclude visually hidden badges and icon glyphs.
        const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
        let text = '', t;
        while ((t=w.nextNode())) {
            let p=t.parentElement, ok=true;
            while (p && p!==n) {
                if (p.matches('i,svg,script,style,[hidden]') || getComputedStyle(p).display==='none' || getComputedStyle(p).visibility==='hidden') {ok=false;break;}
                p=p.parentElement;
            }
            if (ok) text += ' '+t.nodeValue;
        }
        return clean(text.replace(/\s+/g,' ')) || clean(n.title);
    }
    function suggested(label) {
        const l=label.toLowerCase();
        if (/love score|телефон|^phone$|репродукц|reproduct|отношени|storyweaver|everstory|сюжет/.test(l)) return 'love';
        if (/гардероб|wardrobe|каталог образов|внешност|appearance|галерея|gallery|outfit/.test(l)) return 'looks';
        if (/ранее в этой|книжная полка|notebook|memory|extblocks|chat digest|память|сводк|digest|книг/.test(l)) return 'story';
        if (/data bank|прикрепить|attach|токен|token|перевести|translate|translation|перевод/.test(l)) return 'tools';
        return OTHER;
    }
    function defaultPref(row) {
        const group=suggested(row.label);
        return { group:settings.groups.some(g=>g.id===group)?group:OTHER, favorite:/^love score$|^телефон$|^phone$|^гардероб$|^wardrobe$/i.test(row.label), hidden:false, alias:'' };
    }
    function pref(row) {
        const raw=Object.prototype.hasOwnProperty.call(settings.items,row.key)?settings.items[row.key]:null;
        if (!isObject(raw)) return defaultPref(row);
        return {group:settings.groups.some(g=>g.id===raw.group)?raw.group:OTHER, favorite:raw.favorite===true, hidden:raw.hidden===true, alias:clean(raw.alias,60)};
    }
    function updatePref(row, delta) {
        settings.items[row.key]={...pref(row),...delta}; save();
    }
    function discover(root) {
        const result=[], used=new Map(); let pagination=false;
        for (const child of root.children) {
            if (!visible(child)) continue;
            const candidates=child.classList.contains('extension_container') ? [...child.children] : [child];
            for (const n of candidates) {
                if (!visible(n) || !n.matches('div,a,button,span,li,[role="button"]')) continue;
                const label=labelOf(n);
                if (/\b\d+\s*\/\s*\d+\b/.test(label) || /pagin|pager/i.test(n.id+' '+n.className)) {pagination=true;continue;}
                if (!label || n.matches('[aria-disabled="true"],:disabled') || n.querySelector('input,select,textarea,form,button,a[href], [role="slider"], [contenteditable="true"]')) continue;
                const base=n.id ? `id:${n.id}` : child.id ? `container:${child.id}:${label}` : `label:${label}`;
                const count=used.get(base)||0;used.set(base,count+1);
                const key=count?`${base}#${count}`:base;
                const glyph=n.querySelector('i');
                // Only retain Font Awesome icon tokens, not arbitrary extension CSS classes.
                const classes=glyph ? [...glyph.classList].filter(x=>/^fa(?:s|r|b|-[-\w]+)?$/.test(x)) : [];
                result.push({key,label,target:n,classes:classes.length?classes:['fa-solid','fa-puzzle-piece']});
            }
        }
        return {result,pagination};
    }
    function ordered(list) {
        const rank=new Map(settings.order.map((key,i)=>[key,i]));
        return [...list].sort((a,b)=>(rank.get(a.key)??Infinity)-(rank.get(b.key)??Infinity));
    }
    function note(value) { return el('div','sms-note',value); }
    function heading(value) { return el('div','sms-heading',value); }
    function formLabel(name, control) { const wrap=el('label','sms-field');wrap.append(el('span','sms-note',name),control);return wrap; }
    function textInput(value,placeholder,max=60) {const n=el('input','sms-input');n.type='text';n.maxLength=max;n.value=value;n.placeholder=placeholder;return n;}
    function selectOf(items,value) {const n=el('select','sms-input');for(const [v,l] of items){const o=el('option','',l);o.value=v;n.append(o);}n.value=value;return n;}
    function checkbox(name,value,fn) {const label=el('label','sms-check');const n=el('input');n.type='checkbox';n.checked=value;n.addEventListener('change',()=>fn(n.checked));label.append(n,el('span','',name));return label;}
    function line(...children) {const n=el('div','sms-line');n.append(...children);return n;}
    function setView(next) { view=next;render(); }
    function rowButton(row) {
        const p=pref(row), b=button(p.alias||row.label,()=>activate(row),{cls:'sms-action'});
        const glyph=el('i',row.classes.join(' '));glyph.setAttribute('aria-hidden','true');b.prepend(glyph);b.title=p.alias ? `${p.alias} · ${row.label}` : row.label;return b;
    }
    function category(container,g,items) {
        if (!items.length) return;
        const b=button(g.name,()=>{openGroup=openGroup===g.id?'':g.id;render();},{icon:g.icon,cls:'sms-category'});
        b.setAttribute('aria-expanded',String(openGroup===g.id));b.append(el('small','sms-count',String(items.length)),icon(openGroup===g.id?'fa-chevron-down':'fa-chevron-right','sms-chevron'));
        container.append(b);
        if (openGroup===g.id) {const box=el('div','sms-group');for(const row of items)box.append(rowButton(row));container.append(box);}
    }
    function render() {
        if (!panel) return;
        const scroll=panel.querySelector('.sms-scroll')?.scrollTop||0;
        panel.replaceChildren();
        const bar=el('div','sms-bar');
        if(view==='home') bar.append(icon('fa-wand-magic-sparkles'),el('strong','sms-title','Magic Shelf'),button('',()=>setView('edit'),{icon:'fa-gear',title:'Настройки меню'}));
        else bar.append(button('',()=>setView(view==='edit'?'home':'edit'),{icon:'fa-arrow-left',title:'Назад'}),el('strong','sms-title',view==='edit'?'Настройки':view==='item'?'Инструмент':'Папка'));
        panel.append(bar);
        const body=el('div','sms-scroll'); panel.append(body);
        if(view==='home') {
            const favorites=[], byGroup=new Map();
            for(const row of ordered(rows)) {
                const preference=pref(row);
                if(preference.hidden)continue;
                if(preference.favorite){favorites.push(row);continue;}
                if(!byGroup.has(preference.group))byGroup.set(preference.group,[]);
                byGroup.get(preference.group).push(row);
            }
            if(favorites.length){body.append(heading('Избранное'));favorites.forEach(r=>body.append(rowButton(r)));}
            const groups=[...settings.groups,{id:OTHER,name:'Без категории',icon:'fa-folder-open'}];
            for(const g of groups)category(body,g,byGroup.get(g.id)||[]);
            if(!favorites.length&&!byGroup.size)body.append(note('Нет доступных пунктов. Скрытые можно вернуть в настройках.'));
            body.append(button('Все / оригинал',teardown,{icon:'fa-list',cls:'sms-native'}));
            if(panel.dataset.pagination==='true')body.append(note('Текущая страница. Другие — в оригинальном меню.'));
        } else if(view==='edit') {
            body.append(checkbox('Включить Magic Shelf',settings.enabled,v=>{setEnabled(v);}),heading('Папки'));
            for(const g of settings.groups)body.append(button(g.name,()=>{editingGroup=g.id;setView('group');},{icon:g.icon,cls:'sms-category'}));
            body.append(button('Новая папка',()=>{editingGroup='';setView('group');},{icon:'fa-plus'}),heading('Инструменты'));
            for(const r of ordered(rows)) {
                const p=pref(r);
                const b=button(p.alias||r.label,()=>{editingKey=r.key;setView('item');},{icon:p.hidden?'fa-eye-slash':p.favorite?'fa-star':'fa-sliders'});body.append(b);
            }
            body.append(note('Здесь доступны пункты открытой страницы, в том числе скрытые самим Magic Shelf.'),button('Оригинальное меню',teardown,{icon:'fa-list'}));
        } else if(view==='item') {
            const r=rows.find(x=>x.key===editingKey);
            if(!r){setView('edit');return;}
            const p=pref(r), alias=textInput(p.alias,r.label);
            const group=selectOf([[OTHER,'Без категории'],...settings.groups.map(g=>[g.id,g.name])],p.group);
            const favorite=el('input');favorite.type='checkbox';favorite.checked=p.favorite;
            const hidden=el('input');hidden.type='checkbox';hidden.checked=p.hidden;
            const f=el('label','sms-check');f.append(favorite,el('span','','В избранном'));
            const h=el('label','sms-check');h.append(hidden,el('span','','Скрыть из меню'));
            body.append(heading(r.label),formLabel('Название в меню',alias),formLabel('Папка',group),f,h,
                button('Сохранить',()=>{updatePref(r,{alias:clean(alias.value,60),group:group.value,favorite:favorite.checked,hidden:hidden.checked});setView('edit');},{icon:'fa-check'}),
                line(button('Выше',()=>moveRow(r,-1),{icon:'fa-arrow-up'}),button('Ниже',()=>moveRow(r,1),{icon:'fa-arrow-down'})),
                button('Сбросить пункт',()=>{delete settings.items[r.key];settings.order=settings.order.filter(k=>k!==r.key);save();setView('edit');},{icon:'fa-rotate-left'}));
        } else if(view==='group') {
            const g=settings.groups.find(x=>x.id===editingGroup), name=textInput(g?.name||'','Название папки');
            const glyph=selectOf(ICONS.map((i,j)=>[i,['Папка','Книга','Сердце','Одежда','Инструменты','Звезда','Палочка','Картинка','Часы','Игра','Перо','Луна'][j]]),g?.icon||'fa-folder');
            body.append(formLabel('Название',name),formLabel('Иконка',glyph),button('Сохранить',()=>{
                const value=clean(name.value,60);if(!value){name.focus();return;}
                if(g){g.name=value;g.icon=glyph.value;}else if(settings.groups.length<40){settings.groups.push({id:`folder-${Date.now()}-${Math.random().toString(36).slice(2,7)}`,name:value,icon:glyph.value});}
                else {name.setCustomValidity('Максимум 40 папок');name.reportValidity();return;}
                save();setView('edit');
            },{icon:'fa-check'}));
            if(g)body.append(line(button('Выше',()=>moveGroup(g,-1),{icon:'fa-arrow-up'}),button('Ниже',()=>moveGroup(g,1),{icon:'fa-arrow-down'})),button('Удалить папку',()=>{
                settings.groups=settings.groups.filter(x=>x.id!==g.id);for(const p of Object.values(settings.items))if(isObject(p)&&p.group===g.id)p.group=OTHER;
                if(openGroup===g.id)openGroup='';save();setView('edit');
            },{icon:'fa-trash'}),note('Пункты из удалённой папки останутся в разделе «Без категории».'));
        }
        body.scrollTop=scroll;
    }
    function moveRow(r,d) {
        const p=pref(r), group=ordered(rows.filter(x=>{const a=pref(x);return a.favorite===p.favorite&&(p.favorite||a.group===p.group); }));
        const i=group.findIndex(x=>x.key===r.key),j=i+d;if(j<0||j>=group.length)return;
        const keys=ordered(rows).map(x=>x.key), a=keys.indexOf(group[i].key), b=keys.indexOf(group[j].key);[keys[a],keys[b]]=[keys[b],keys[a]];
        settings.order=[...keys,...settings.order.filter(k=>!keys.includes(k))].slice(0,1000);save();setView('edit');
    }
    function moveGroup(g,d){const i=settings.groups.indexOf(g),j=i+d;if(j<0||j>=settings.groups.length)return;[settings.groups[i],settings.groups[j]]=[settings.groups[j],settings.groups[i]];save();setView('edit');}
    function position() {
        if(!panel||!menu)return;
        const rect=menu.getBoundingClientRect(), viewport=window.visualViewport;
        const left=viewport?.offsetLeft??0, top=viewport?.offsetTop??0;
        const width=viewport?.width??window.innerWidth, height=viewport?.height??window.innerHeight;
        const gutter=4, availableWidth=width-2*gutter, availableHeight=height-2*gutter;
        if(rect.width<=0||rect.height<=0||availableWidth<=0||availableHeight<=0){teardown();return;}

        const panelWidth=Math.min(rect.width,availableWidth);
        const x=Math.max(left+gutter,Math.min(rect.left,left+width-panelWidth-gutter));
        const opensBelow=menu.dataset.popperPlacement?.startsWith('bottom');
        const edge=opensBelow?rect.top:rect.bottom;
        const room=Math.min(60,availableHeight);
        const min=top+gutter+(opensBelow?0:room);
        const max=top+height-gutter-(opensBelow?room:0);
        const anchor=Math.max(min,Math.min(edge,max));

        panel.style.width=`${panelWidth}px`;
        panel.style.left=`${x}px`;
        panel.style.top=opensBelow?`${anchor}px`:'auto';
        panel.style.bottom=opensBelow?'auto':`${window.innerHeight-anchor}px`;
        panel.style.maxHeight=`${opensBelow?top+height-gutter-anchor:anchor-top-gutter}px`;
    }
    function teardown() {
        closeObserver?.disconnect();closeObserver=null;
        document.removeEventListener('keydown',onKey,true);
        window.removeEventListener('resize',position);window.visualViewport?.removeEventListener('resize',position);window.visualViewport?.removeEventListener('scroll',position);
        panel?.remove();panel=null;menu?.classList.remove('sms-source-hidden');rows=[];menu=null;
    }
    function activate(row) {
        const target=row.target;teardown();
        if(!visible(target))return;
        // Original node remains connected: direct and delegated click handlers both work.
        target.click();
    }
    function openShelf(root) {
        if(!visible(root))return;
        const found=discover(root);if(!found.result.length)return;
        menu=root;rows=found.result;view='home';openGroup='';
        const computed=getComputedStyle(root);
        panel=el('section','sms-panel');panel.setAttribute('aria-label','Sora Magic Shelf');panel.dataset.pagination=String(found.pagination);
        panel.style.fontFamily=computed.fontFamily;panel.style.fontSize=computed.fontSize;
        panel.style.backgroundColor=computed.backgroundColor;panel.style.borderColor=computed.borderColor;panel.style.borderRadius=computed.borderRadius;
        panel.style.backdropFilter=computed.backdropFilter;panel.style.boxShadow=computed.boxShadow;
        // Controls don't bubble to ST's document-wide close handler.
        panel.addEventListener('click',e=>e.stopPropagation());
        render();document.body.append(panel);position();
        if(!panel)return;
        root.classList.add('sms-source-hidden');
        closeObserver=new MutationObserver(records=>{
            if(root.hidden||root.style.display==='none'||
                (records.some(record=>record.attributeName==='class')&&getComputedStyle(root).display==='none'))teardown();
            else if(records.some(record=>record.attributeName==='data-popper-placement'))position();
        });
        closeObserver.observe(root,{attributes:true,attributeFilter:['style','class','hidden','data-popper-placement']});
        document.addEventListener('keydown',onKey,true);
        window.addEventListener('resize',position,{passive:true});window.visualViewport?.addEventListener('resize',position,{passive:true});window.visualViewport?.addEventListener('scroll',position,{passive:true});
    }
    function cancelOpen() {
        if(pendingOpen?.frame)cancelAnimationFrame(pendingOpen.frame);
        pendingOpen=null;
    }
    function onWandClick() {
        if(!settings.enabled)return;
        cancelOpen();
        if(panel){teardown();return;}
        const root=document.getElementById('extensionsMenu');
        if(!root)return;
        const request=pendingOpen={frame:0};
        const afterEffects=()=>{
            if(pendingOpen!==request)return;
            request.frame=requestAnimationFrame(()=>{
                pendingOpen=null;
                try {openShelf(root);}
                catch(error) {
                    teardown();
                    console.warn('[Sora Magic Shelf] Using the native menu:',error);
                }
            });
        };
        // ST queues fadeIn/fadeOut before our listener. Also support synchronous menus.
        const effects=window.jQuery?.(root)?.promise?.('fx');
        if(effects)effects.done(afterEffects);
        else afterEffects();
    }
    function onKey(e) {
        if(e.key==='Escape'){
            e.preventDefault();
            wand.click();
        }
    }
    function setEnabled(v) {
        settings.enabled=!!v;save();if(settingsToggle)settingsToggle.checked=settings.enabled;
        if(status)status.textContent=settings.enabled?'Органайзер включён. Открой палочку.':'Используется оригинальное меню.';
        if(!v){cancelOpen();teardown();}
    }
    function addSettings() {
        const host=document.getElementById('extensions_settings2')||document.getElementById('extensions_settings');
        if(!host||document.getElementById('sms-settings'))return;
        const box=el('div','sms-settings');box.id='sms-settings';
        const title=el('h4','','Sora Magic Shelf');
        const check=checkbox('Организовать меню палочки',settings.enabled,setEnabled);settingsToggle=check.querySelector('input');
        status=note(settings.enabled?'Органайзер включён. Открой палочку.':'Используется оригинальное меню.');
        box.append(title,check,status,note('Папки, избранное и скрытие настраиваются через шестерёнку в палочке. Оригинальные кнопки не удаляются.'));
        host.append(box);
    }
    function boot() {
        if(!initSettings()){console.warn('[Sora Magic Shelf] ST settings API unavailable; not activated.');return;}
        addSettings();
        wand=document.getElementById('extensionsMenuButton');
        wand?.addEventListener('click',onWandClick);
    }
    // ST extensions initialize after application scripts; use DOM ready without polling.
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();
