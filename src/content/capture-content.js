/**
 * SiteSnap Capture Content Script — reference-Style Fast Capture Engine
 *
 * Architecture ported from reference extension's proven approach:
 *   1. ScrollFinder — Detects the primary scrollable container (inner div or document)
 *   2. StyleManager — One-time CSS fixup at init (fixed→absolute, sticky→relative,
 *      disable transitions, hide scrollbars, parallax hacks)
 *   3. Arrangements — Pre-computes ALL scroll positions and regions upfront
 *   4. Tight capture loop — 20ms settle per frame, no per-frame DOM probing
 *
 * The background orchestrator simply iterates over pre-computed positions.
 */
(() => {
  const FLAG = '__sitesnapCaptureContentInstalled';
  if (window[FLAG]) return;
  window[FLAG] = true;

  // ════════════════════════════════════════════════════════════════════════════
  // SearchNodes — DOM tree walker (ported from reference)
  // ════════════════════════════════════════════════════════════════════════════

  const IGNORE_NODE_NAMES = new Set(['SCRIPT', 'HEAD', 'STYLE', 'LINK', 'META']);

  class SearchNodes {
    constructor(root, options = {}) {
      this.root = root || document.body || document.documentElement;
      this.autoAdd = Boolean(options.autoAdd);
      this.ignoreHidden = options.ignoreHidden !== false;
      this.search = this.root ? [this.root] : [];
    }

    hasNext() {
      return this.search.length > 0;
    }

    next() {
      const node = this.search.pop();
      if (this.autoAdd) this.addAll(node.childNodes);
      return node;
    }

    addAll(childNodes) {
      const children = Array.from(childNodes).filter((node) => {
        if (node.nodeType !== Node.ELEMENT_NODE) return false;
        if (IGNORE_NODE_NAMES.has(node.nodeName)) return false;
        if (this.ignoreHidden && this._isHidden(node)) return false;
        return true;
      });
      this.search.push(...children);
      return this;
    }

    _isHidden(node) {
      if (!node || node.nodeType !== Node.ELEMENT_NODE) return false;
      const style = getComputedStyle(node);
      if (style.display === 'none' || style.visibility === 'hidden') return true;
      const h = parseInt(style.height, 10);
      const w = parseInt(style.width, 10);
      if (h === 0 && style.overflowY === 'hidden' && style.position !== 'static') return true;
      if (w === 0 && style.overflowX === 'hidden' && style.position !== 'static') return true;
      return false;
    }
  }

  // ════════════════════════════════════════════════════════════════════════════
  // Geometry helpers
  // ════════════════════════════════════════════════════════════════════════════

  const FRAME_TAGS = new Set(['iframe', 'frame']);
  const isFrame = (el) => FRAME_TAGS.has(el.tagName.toLowerCase());

  function getElementOffset(el, isFrameEl) {
    isFrameEl = isFrameEl != null ? isFrameEl : isFrame(el);
    const rect = el.getBoundingClientRect();
    let width = rect.width;
    let height = rect.height;
    let left = 0;
    let top = 0;
    let cursor = el;

    while (cursor) {
      left += cursor.offsetLeft;
      if (cursor === document.body) {
        top += cursor.getBoundingClientRect().top + window.scrollY;
      } else {
        top += cursor.offsetTop;
      }
      const transform = getTransformMatrix(cursor);
      if (transform) {
        left += transform.m41;
        top += transform.m42;
      }
      cursor = cursor.offsetParent;
    }

    const result = { left, top, width, height };

    if (isFrameEl) {
      const box = getBoxInsets(el);
      result.box = box;
      result.left += box.left;
      result.top += box.top;
      result.width -= box.left + box.right;
      result.height -= box.top + box.bottom;
    }

    return result;
  }

  function getTransformMatrix(el) {
    if (window.DOMMatrix || window.WebKitCSSMatrix) {
      const style = window.getComputedStyle(el);
      const transform = style.transform || style.webkitTransform;
      if (window.DOMMatrix) return new window.DOMMatrix(transform);
      if (window.WebKitCSSMatrix) return new window.WebKitCSSMatrix(transform);
    }
    return null;
  }

  function getBoxInsets(el) {
    const style = window.getComputedStyle(el);
    const px = (prop) => { const v = parseFloat(style[prop]); return isNaN(v) ? 0 : v; };
    return {
      left: px('borderLeftWidth') + px('paddingLeft'),
      right: px('borderRightWidth') + px('paddingRight'),
      top: px('paddingTop') + px('borderTopWidth'),
      bottom: px('paddingBottom') + px('borderBottomWidth'),
    };
  }

  function isChrome49() {
    const m = /Chrome\/([0-9]+)/.exec(navigator.userAgent);
    return m && m[1] === '49';
  }

  // ════════════════════════════════════════════════════════════════════════════
  // ScrollFinder — Detects the primary scrollable container (ported from reference)
  // ════════════════════════════════════════════════════════════════════════════

  const ScrollFinder = {
    empty() {
      return { type: 'empty' };
    },

    find(windowWidth, windowHeight, fullWidth, fullHeight, root) {
      const empty = this.empty();
      const widthOverflow = fullWidth > windowWidth + 15;
      const heightOverflow = fullHeight > windowHeight + 15;

      if (widthOverflow || heightOverflow) return empty;

      if (window.location.protocol === 'chrome-extension:' &&
          window.location.pathname === '/editor.html') {
        return empty;
      }

      root = root || document.body;
      if (!root) return empty;

      if (!isFrame(root)) {
        // Try vertical first (most common), then horizontal
        const vert = this._findByDim(root, true);
        if (vert && vert.elt !== document.body) return vert;
        const horiz = this._findByDim(root, false);
        if (horiz && horiz.elt !== document.body) return horiz;
        if (vert || horiz) return vert || horiz;
      }

      return this._findFrame(windowWidth, windowHeight) || empty;
    },

    _findByDim(root, vertical) {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      let maxScroll = 0;
      let bestElt = root;
      let bestStyle = null;
      let bestOffset = null;

      const walker = new SearchNodes(root);
      while (walker.hasNext()) {
        let added = false;
        const el = walker.next();
        const clientDim = vertical ? el.offsetHeight : el.offsetWidth;
        const scrollDim = vertical ? el.scrollHeight : el.scrollWidth;
        const crossDim = vertical ? el.offsetWidth : el.offsetHeight;

        if (scrollDim > clientDim + 5 && clientDim > 50 && scrollDim > maxScroll && crossDim > 40) {
          const style = window.getComputedStyle(el);
          const overflow = vertical ? style.overflowY : style.overflowX;
          const isPerfectScrollbar =
            ['ps', 'ps-container'].some((c) => el.classList.contains(c)) &&
            (vertical ? ['ps-active-y', 'ps--active-y'] : ['ps-active-x', 'ps--active-x'])
              .some((c) => el.classList.contains(c));

          if (style.pointerEvents !== 'none' && (overflow !== 'hidden' && overflow !== 'visible' || isPerfectScrollbar)) {
            const offset = getElementOffset(el);
            const pad = 18;
            if (offset.left + pad >= 0 && offset.left + offset.width <= vw + pad &&
                offset.top + pad >= 0 && offset.top + offset.height <= vh + pad) {
              bestOffset = offset;
              maxScroll = scrollDim;
              bestElt = el;
              bestStyle = style;
              added = true;
            }
          }
        }
        if (!added) walker.addAll(el.childNodes);
      }

      bestOffset = bestOffset || getElementOffset(bestElt);
      let height = bestOffset.height;
      let width = bestOffset.width;
      const scrollWidth = bestElt.scrollWidth;
      const scrollHeight = bestElt.scrollHeight;

      // Handle hidden overflow on the cross-axis
      if (bestStyle && bestStyle[vertical ? 'overflowX' : 'overflowY'] === 'hidden') {
        if (vertical) {
          const pl = parseFloat(bestStyle.paddingLeft) || 0;
          const pr = parseFloat(bestStyle.paddingRight) || 0;
          bestOffset.left += pl;
          width -= pl + pr;
        } else {
          const pt = parseFloat(bestStyle.paddingTop) || 0;
          const pb = parseFloat(bestStyle.paddingBottom) || 0;
          bestOffset.top += pt;
          height -= pt + pb;
        }
      }

      if (bestElt === document.body) return null;
      if (root !== document.body && bestElt === root &&
          Math.abs(scrollWidth - width) <= 2 && Math.abs(scrollHeight - height) <= 2) {
        return null;
      }

      let left = bestOffset.left;
      // Special Trello-style pivot table handling
      if (bestElt.classList.contains('bodyCells') &&
          document.querySelector('.pivotTableContainer .bodyCells') === bestElt) {
        width = left + width;
        left = 0;
      }

      if (bestOffset.left + width > innerWidth && bestOffset.left < vw) {
        width = vw - bestOffset.left;
      }
      if (bestOffset.top + height > innerHeight && bestOffset.top < vh) {
        height = vh - bestOffset.top;
      }

      return {
        type: 'elt',
        elt: bestElt,
        scrollHeight: Math.max(height, scrollHeight),
        scrollWidth: Math.max(width, scrollWidth),
        top: bestOffset.top,
        bottom: bestOffset.top + height,
        left,
        right: left + width,
        height,
        width,
        ready: true,
      };
    },

    _findFrame(windowWidth, windowHeight) {
      if (isChrome49()) return null;
      const frames = Array.from(document.querySelectorAll('iframe, frame'));
      const minArea = Math.min(windowWidth * windowHeight / 4, 180000);
      let maxArea = 0;
      let best = null;

      for (const frame of frames) {
        const offset = getElementOffset(frame);
        const area = offset.width * offset.height;
        const pad = 18;
        if (area >= minArea && area > maxArea &&
            offset.left + pad >= 0 && offset.left + offset.width <= windowWidth + pad &&
            offset.top + pad >= 0 && offset.top + offset.height <= windowHeight + pad) {
          maxArea = area;
          best = {
            type: 'frame',
            frame,
            width: offset.width,
            height: offset.height,
            top: offset.top,
            left: offset.left,
            url: frame.src,
            tagName: frame.nodeName.toLowerCase(),
            bottom: offset.top + offset.height,
            right: offset.left + offset.width,
            ready: false,
          };
        }
      }
      return best;
    },

    bodyBg() {
      const targets = [document.body, document.documentElement].filter(Boolean);
      for (const el of targets) {
        const bg = window.getComputedStyle(el).backgroundColor || '';
        if (bg !== 'transparent' && !/^rgba\(\d+,\s*\d+,\s*\d+,\s*0\)$/.test(bg)) {
          return bg;
        }
      }
      return '#ffffff';
    },
  };

  // ════════════════════════════════════════════════════════════════════════════
  // StyleManager — One-time CSS fixup (ported from reference)
  // ════════════════════════════════════════════════════════════════════════════

  const POSITIONED = new Set(['absolute', 'fixed', 'relative', 'sticky']);
  let _idCounter = 0;
  const nextId = () => `__SITESNAP_ID_${++_idCounter}_${Date.now()}`;

  function isTransparent(color) {
    const c = (color || '').toLowerCase().replace(/\s+/g, '');
    return ['', 'rgba(0,0,0,0)', '#0000', '#00000000', 'transparent'].includes(c);
  }

  const StyleManager = (() => {
    const stack = [];
    const fixedStack = [];

    function camelToDash(str) {
      return str.replace(/([a-zA-Z])(?=[A-Z])/g, '$1-').toLowerCase();
    }

    function applyStyles(el, styles) {
      if (!el) return;
      let css = `${el.style.cssText}; `;
      for (const prop in styles) {
        css += `${camelToDash(prop)}: ${styles[prop]} !important; `;
      }
      el.style.cssText = css;
    }

    function addToStack(el, styles, targetStack) {
      if (!el || !el.style) return;
      const before = el.style.cssText;
      applyStyles(el, styles);
      targetStack.push({ action: 'css', elt: el, before, after: el.style.cssText });
    }

    function addStyleSheet(css) {
      const style = document.createElement('style');
      style.innerHTML = css;
      const head = document.getElementsByTagName('head')[0] || document.getElementsByTagName('body')[0];
      if (head) {
        head.appendChild(style);
        stack.push({ elt: style, action: 'new_elt' });
      }
    }

    function popStack(s) {
      while (s.length) {
        const entry = s.pop();
        if (!entry) continue;
        switch (entry.action) {
          case 'new_elt':
            if (entry.elt.parentNode) entry.elt.parentNode.removeChild(entry.elt);
            break;
          case 'removed_attr':
            entry.elt.setAttribute(entry.attr, entry.value);
            break;
          case 'func':
            entry.undo();
            break;
          default:
            entry.elt.style.cssText = entry.before;
        }
      }
    }

    const mgr = {
      add(el, styles) { addToStack(el, styles, stack); },
      addFixed(el, styles) { addToStack(el, styles, fixedStack); },
      addStyleSheet,

      popAll() { popStack(stack); },
      popAllFixed() { popStack(fixedStack); },

      pxToInt(v) { return parseInt(v, 10); },
      pxToFloat(v) { return parseFloat(v); },
      isPositioned(pos) { return POSITIONED.has(pos); },

      init() {
        mgr.add(document.documentElement, { scrollBehavior: 'auto' });
        const body = document.body;
        if (body && window.getComputedStyle(body).overflowY === 'scroll') {
          mgr.add(body, { overflowY: 'visible' });
        }
        mgr._initHangingAbsolutes();
        mgr.hideScrollbars();
        mgr.disableTransitions();
        mgr.parallaxHacks();
        mgr.siteHacks();
      },

      initFixed(windowWidth, windowHeight) {
        const body = document.body;
        const bodyStyle = body && window.getComputedStyle(body);
        if (!bodyStyle || bodyStyle.position === 'absolute') return;

        const updates = { position: 'relative' };
        if (bodyStyle.display === 'inline') updates.display = 'block';

        if (mgr.pxToInt(bodyStyle.width) === 0 || mgr.pxToInt(bodyStyle.height) === 0) {
          mgr.add(body, { backgroundColor: 'transparent', backgroundImage: 'none' });
          return;
        }

        let boxRisky = false;
        if (bodyStyle.maxWidth === 'none' && mgr.pxToInt(bodyStyle.minWidth) === 0 &&
            mgr.pxToInt(bodyStyle.marginLeft) === 0) {
          updates.minWidth = '100vw';
          boxRisky = _isBoxSizingRisky(bodyStyle);
        }
        if (bodyStyle.maxHeight === 'none' && mgr.pxToInt(bodyStyle.minHeight) === 0) {
          updates.minHeight = '100vh';
          boxRisky = boxRisky || _isBoxSizingRisky(bodyStyle, true);
        }
        if (bodyStyle.marginTop !== '0px') {
          const pt = mgr.pxToInt(bodyStyle.paddingTop) + mgr.pxToInt(bodyStyle.marginTop);
          updates.paddingTop = `${pt}px`;
          updates.marginTop = '0px';
          boxRisky = true;
        }
        if (bodyStyle.marginBottom !== '0px') {
          const pb = mgr.pxToInt(bodyStyle.paddingBottom) + mgr.pxToInt(bodyStyle.marginBottom);
          updates.paddingBottom = `${pb}px`;
          updates.marginBottom = '0px';
          boxRisky = true;
        }
        if (boxRisky) updates.boxSizing = 'border-box';
        mgr.add(body, updates);
      },

      collectFixedSnapshot(scrollableElt) {
        const result = mgr._getFixedAndStickyElts(scrollableElt);
        mgr.fixedAndSticky = result;
        return result;
      },

      updateFixed(scrollableElt, isTopOfElt, fullHeight, fullWidth, options = {}) {
        const result = options?.snapshot || mgr.collectFixedSnapshot(scrollableElt);
        const { fixed, sticky, fixedBg, fixedHeader } = result;
        const hideFixedHeader = options?.hideFixedHeader === true;

        // Keep top headers on the first/top capture row, hide on non-top rows.
        if (hideFixedHeader && !isTopOfElt) {
          fixedHeader.forEach((el) => {
            mgr.addFixed(el, { visibility: 'hidden', overflow: 'hidden' });
          });
        }

        // Convert fixed → absolute
        fixed.forEach((el) => {
          const style = window.getComputedStyle(el);
          const left = mgr.pxToFloat(style.left);
          const top = mgr.pxToFloat(style.top);
          const width = mgr.pxToFloat(style.width);
          const height = mgr.pxToFloat(style.height);

          mgr.addFixed(el, { position: 'absolute', transition: 'none' });
          const parent = el.offsetParent;
          if (!parent) return;

          const parentOffset = getElementOffset(parent);
          const updates = {};
          const newLeft = left - parentOffset.left;
          const newTop = top - parentOffset.top;

          if (!isNaN(newLeft) && newLeft <= 0) updates.left = `${newLeft}px`;
          if (!isNaN(newTop) && newTop <= 0) {
            updates.top = `${newTop}px`;
            updates.height = `${height}px`;
            updates.bottom = 'auto';
          }
          if (updates.left && !updates.right) updates.width = `${width}px`;
          if (Object.keys(updates).length) {
            if (updates.width) updates.maxWidth = updates.width;
            if (updates.height) updates.maxHeight = updates.height;
            mgr.addFixed(el, updates);
          }
        });

        // Convert sticky → relative
        sticky.forEach((el) => {
          mgr.addFixed(el, { position: 'relative', top: 'auto', left: 'auto', right: 'auto', bottom: 'auto' });
        });

        // Handle fixed backgrounds
        fixedBg.forEach((el) => {
          const bgUpdates = { backgroundAttachment: 'scroll' };
          const style = window.getComputedStyle(el);
          if (isTransparent(style.backgroundColor) && style.backgroundRepeat === 'no-repeat') {
            bgUpdates.backgroundRepeat = 'repeat';
          }
          if (style.backgroundSize === 'cover') {
            bgUpdates.backgroundSize = `${window.innerWidth}px`;
          }
          mgr.addFixed(el, bgUpdates);
        });

        return fixed.length + sticky.length;
      },

      _getFixedAndStickyElts(scrollableElt) {
        const fixed = [];
        const sticky = [];
        const fixedBg = [];
        const fixedHeader = [];
        const root = scrollableElt || document.body;

        if (!root) return { fixed, sticky, fixedBg, fixedHeader };
        const walker = new SearchNodes(root, { autoAdd: true });

        while (walker.hasNext()) {
          const el = walker.next();
          if (el === root) continue;
          const style = window.getComputedStyle(el);

          switch (style.position) {
            case 'sticky':
              sticky.push(el);
              break;
            case 'fixed': {
              const rect = getElementOffset(el);
              const nearTop = rect.top < 20;
              const tallEnough = el.offsetHeight > window.innerHeight - rect.top - 20;

              if (nearTop && rect.height > tallEnough) {
                if (!_hasOverflowHiddenParent(el)) fixedHeader.push(el);
              } else if (rect.top + rect.height > 0 && rect.left + rect.width > 0 &&
                         rect.top < window.innerHeight && rect.left < window.innerWidth &&
                         !(rect.height > window.innerHeight && rect.width >= 2 * window.innerWidth / 3)) {
                if (!_hasOverflowHiddenParent(el)) fixed.push(el);
              }
              break;
            }
          }

          if (style.backgroundAttachment === 'fixed') {
            fixedBg.push(el);
          }
        }

        return { fixed, sticky, fixedBg, fixedHeader, innerAbsolutes: [] };
      },

      _initHangingAbsolutes() {
        const body = document.body;
        if (!body) return;
        const bodyStyle = window.getComputedStyle(body);
        if (mgr.isPositioned(bodyStyle.position)) return;

        const hanging = [];
        const walker = new SearchNodes(body);
        while (walker.hasNext()) {
          const el = walker.next();
          const s = window.getComputedStyle(el);
          if (s.position === 'absolute') {
            const tag = el.nodeName.toLowerCase();
            if (['iframe', 'img'].includes(tag) &&
                mgr.pxToInt(s.width) <= 5 && mgr.pxToInt(s.height) <= 5) continue;
            hanging.push({ elt: el, style: s });
          } else if (!mgr.isPositioned(s.position)) {
            walker.addAll(el.childNodes);
          }
        }

        const bodyRect = body.getBoundingClientRect();
        const bodyX = bodyRect.left + window.scrollX;
        const bodyY = bodyRect.top + window.scrollY;

        hanging.forEach(({ elt, style: s }) => {
          const absLeft = mgr.pxToFloat(s.left);
          const absTop = mgr.pxToFloat(s.top) + mgr.pxToFloat(bodyStyle.marginTop);
          mgr.add(elt, {
            width: s.width,
            height: s.height,
            left: `${absLeft - bodyX}px`,
            top: `${absTop - bodyY}px`,
            right: 'auto',
            bottom: 'auto',
          });
        });
      },

      hideScrollbars() {
        const isMobile = (() => { try { document.createEvent('TouchEvent'); return true; } catch { return false; } })();
        const isImage = document.contentType && document.contentType.startsWith('image/');
        if (isMobile || isImage) mgr.add(document.documentElement, { overflow: 'hidden' });

        addStyleSheet(
          'html::-webkit-scrollbar, body::-webkit-scrollbar { width: 0 !important; height: 0 !important }' +
          'html, body { scrollbar-width: none !important }'
        );

        try { window.dispatchEvent(new CustomEvent('resize')); } catch { /* ignore */ }
      },

      hideScrollbarsInner(elt) {
        if (!elt.id) elt.id = nextId();
        const sel = `#${CSS.escape(elt.id)}`;
        addStyleSheet(
          `${sel}::-webkit-scrollbar { width: 0 !important; height: 0 !important }` +
          `${sel} { scrollbar-width: none !important }`
        );
        // Briefly force overflow:hidden to trigger layout, then restore
        const saved = ['overflow', 'overflowY', 'overflowX'].reduce((acc, p) => {
          acc[p] = elt.style[p]; return acc;
        }, {});
        elt.style.overflow = 'hidden';
        ['overflow', 'overflowY', 'overflowX'].forEach((p) => { elt.style[p] = saved[p]; });
      },

      disableTransitions() {
        addStyleSheet(`* {
          transition: none !important;
          transition-delay: 0s !important;
          animation-duration: 0s !important;
          animation-delay: 0s !important;
        }`);

        // Disable AOS (Animate On Scroll)
        const aosAttr = 'data-aos';
        const aosElts = Array.from(document.querySelectorAll(`[${aosAttr}]`));
        aosElts.forEach((el) => {
          const val = el.getAttribute(aosAttr);
          el.removeAttribute(aosAttr);
          stack.push({ elt: el, action: 'removed_attr', attr: aosAttr, value: val });
        });

        // Disable Skrollr
        if (document.documentElement.classList.contains('skrollr')) {
          const target = document.body || document.head;
          if (target) {
            const s = document.createElement('script');
            s.innerHTML = 'try { skrollr.init().destroy(); } catch(e) {}';
            try { target.appendChild(s); } catch { /* ignore */ }
          }
        }

        // Disable animateme
        window.dispatchEvent(new CustomEvent('animateme:destroy'));
        stack.push({ action: 'func', undo: () => window.dispatchEvent(new CustomEvent('animateme:enable')) });

        // Squarespace parallax items
        if (document.querySelector('body > .Parallax-host-outer .Parallax-host')) {
          addStyleSheet(`.Parallax-item, .Parallax-item figure {
            position: absolute !important;
            transform: translate3d(0px, 0px, 0px) !important;
          }`);
        }

        // Generic parallax-scrolling
        const parallaxSel = 'body.parallax-scrolling #parallax-images .image-container';
        if (document.querySelector(parallaxSel)) {
          addStyleSheet(`${parallaxSel}, ${parallaxSel} img {
            transform: translate3d(0px, 0px, 0px) !important;
          }`);
        }

        // data-parallax mirror
        const parallaxMirrors = Array.from(document.querySelectorAll('[data-parallax="scroll"][data-image-src]'));
        const mirrors = Array.from(document.getElementsByClassName('parallax-mirror'));
        if (parallaxMirrors.length && parallaxMirrors.length === mirrors.length) {
          addStyleSheet('.parallax-mirror { display: none !important; }');
          parallaxMirrors.forEach((el) => {
            mgr.add(el, {
              backgroundImage: `url(${el.dataset.imageSrc})`,
              backgroundPosition: 'center',
              backgroundSize: 'cover',
            });
          });
        }
      },

      parallaxHacks() {
        // Wix parallax
        const wixSelectors = [
          'div[data-effect="BackgroundParallax"] > .bgImage',
          'div[data-effect="BackgroundParallaxZoom"] > .bgImage',
        ];
        if (wixSelectors.some((s) => document.querySelector(s))) {
          addStyleSheet(`
            div[data-effect="BackgroundParallax"] { position: absolute !important; left: auto !important; top: auto !important; }
            div[data-effect="BackgroundParallaxZoom"] { position: absolute !important; }
            .bgImage[data-type="image"] { transform: translate3d(0, 0, 0) !important; }
          `);
        }

        // Squarespace load effects
        const sqSel = '.enable-load-effects .Parallax-host .Parallax-item figure';
        if (document.querySelector(sqSel)) {
          addStyleSheet(`${sqSel} { opacity: 1 !important; transition: all 0 ease-in-out; }`);
        }
      },

      siteHacks() {
        // Google progressbars
        document.querySelectorAll('[role="progressbar"]').forEach((el) => {
          if (el.style.display === 'none') mgr.add(el, { visibility: 'hidden' });
        });
        // Squarespace figure opacity
        addStyleSheet('.sqs-layout .sqs-row .sqs-block-content figure { opacity: 1 !important; }');
        // Quora sticky answer bar
        if (window.location.host.endsWith('quora.com')) {
          addStyleSheet('.Answer.ActionBar.sticky { position: static !important }');
        }
        // Adwords sticky
        addStyleSheet('[stickyclass="sticky"], ess-particle-table [role="row"], [acxscrollhost] .header-sticky-container { transform: translate(0px, 0px) !important }');
        // Notion tables
        if (document.querySelector('.notion-scroller')) {
          addStyleSheet('.notion-scroller > .notion-table-view > .notion-selectable > div { transform: none !important; }');
        }
      },

      postWarmupHacks() {
        const heroUnits = Array.from(document.getElementsByClassName('hero-unit')).filter((el) => el.style.height);
        if (heroUnits.length) {
          const rules = heroUnits.map((el) => {
            if (!el.id) el.id = nextId();
            return `#${CSS.escape(el.id)} { height: ${el.style.height} !important; }`;
          }).join('\n');
          addStyleSheet(rules);
        }
      },
    };

    return mgr;
  })();

  function _hasOverflowHiddenParent(el) {
    const parent = el.parentNode;
    if (parent && parent !== document.documentElement && parent !== document.body) {
      if (window.getComputedStyle(parent).overflow === 'hidden') return true;
    }
    return false;
  }

  function _isBoxSizingRisky(style, verticalOnly) {
    const props = ['paddingTop', 'paddingBottom', 'borderTopWidth', 'borderBottomWidth'];
    if (!verticalOnly) props.push('paddingRight', 'paddingLeft', 'borderRightWidth', 'borderLeftWidth');
    const hasNonZero = props.some((p) => style[p] && style[p] !== '0px');
    return style.boxSizing === 'content-box' && hasNonZero;
  }

  // ════════════════════════════════════════════════════════════════════════════
  // Arrangements — Pre-computed scroll positions and regions (ported from reference)
  // ════════════════════════════════════════════════════════════════════════════

  class Arrangements {
    constructor() {
      this.scrollable = null;
      this.regions = [];
      this.bgRegions = [];
      this.positions = [];
      this.numPositions = 0;
      this.canvasBg = null;
      this.addedHeightChange = false;
      this.lastPosition = null;
      this.docElt = document.documentElement;
      this.body = document.body;
      this.dimensions = this._getDimensions();
      this.origWindowX = window.scrollX;
      this.origWindowY = window.scrollY;
    }

    _getDimensions() {
      const body = this.body;
      const docElt = this.docElt;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const bodyStyle = body ? window.getComputedStyle(body) : {};

      const widths = [
        docElt.clientWidth, docElt.offsetWidth,
        bodyStyle.overflowX !== 'hidden' ? docElt.scrollWidth : 0,
        body ? body.offsetWidth : 0,
        body && bodyStyle.overflowX !== 'hidden' ? body.scrollWidth : 0,
      ];
      const isHiddenBoth = bodyStyle.overflowY === 'hidden' && bodyStyle.overflowX === 'hidden';
      const docHeights = [docElt.clientHeight, docElt.offsetHeight, isHiddenBoth ? 0 : docElt.scrollHeight];
      const bodyHeights = [body ? body.offsetHeight : 0, body && !isHiddenBoth ? body.scrollHeight : 0];

      const fullWidth = Math.max(...widths.filter((v) => typeof v === 'number'));
      const docEltMaxHeight = Math.max(...docHeights.filter((v) => typeof v === 'number'));
      const bodyMaxHeight = Math.max(...bodyHeights.filter((v) => typeof v === 'number'));
      const fullHeight = Math.max(docEltMaxHeight, bodyMaxHeight);

      return {
        windowWidth: vw,
        windowHeight: vh,
        bodyMaxHeight,
        docEltMaxHeight,
        fullWidth,
        fullHeight,
        nonadjustedFullHeight: fullHeight,
        nonadjustedFullWidth: fullWidth,
      };
    }

    getScrollable() {
      const d = this.dimensions;
      this.scrollable = ScrollFinder.find(d.windowWidth, d.windowHeight, d.fullWidth, d.fullHeight);
      return this.scrollable;
    }

    ignoreScrollable() {
      this.scrollable = ScrollFinder.empty();
    }

    calculate() {
      if (this.scrollable === undefined || this.scrollable === null) this.getScrollable();
      this._setRegions();
      this._setPositions();
    }

    popNextPosition() {
      const next = this.positions.shift();
      this.lastPosition = next || null;
      return next || null;
    }

    addPageHeightChange(position, changeAmount) {
      this.addedHeightChange = true;
      this.positions.unshift(position);

      const affected = this.positions.filter((p) => !p.isFrame && p.isMain && p.scrollY > 0);
      const maxScrollY = Math.max(0, ...affected.map((p) => p.scrollY));
      if (maxScrollY <= 0) return;

      affected.forEach((p) => { p.yAdjust = changeAmount; });
      affected.forEach((p) => {
        if (!p.isFrame && p.scrollY === maxScrollY) {
          const clone = { ...p, scrollY: p.scrollY - changeAmount };
          this.positions.push(clone);
        }
      });
      this.numPositions = this.positions.length;
    }

    _setRegions() {
      const regions = [];
      const bgRegions = [];
      const scrollable = this.scrollable;
      const d = this.dimensions;
      const fw = d.fullWidth;
      const fh = d.fullHeight;
      let scroller = window;

      // Scroll via body if body is taller than docElt
      if (d.bodyMaxHeight - 20 > d.docEltMaxHeight) {
        scroller = this.body;
      }

      if (scrollable.type !== 'empty' && scrollable.ready) {
        // Inner scrollable element
        if (scrollable.type === 'elt') {
          const hasBottom = scrollable.bottom < fh;
          const hasRight = scrollable.right < fw;

          // SE corner region (past scrollable on both axes)
          if (hasBottom && hasRight) {
            regions.push({
              type: 'main',
              page: { elt: scroller, top: scrollable.bottom, left: scrollable.right, right: fw, bottom: fh },
              capture: { delay: 0, x: scrollable.right + (scrollable.scrollWidth - scrollable.width),
                y: scrollable.bottom + (scrollable.scrollHeight - scrollable.height),
                width: fw - scrollable.right, height: fh - scrollable.bottom },
            });
          }
          // SW region (below scrollable, left side)
          if (hasBottom) {
            const sw = {
              type: 'main',
              page: { elt: scroller, top: scrollable.bottom, left: 0, right: scrollable.right, bottom: fh },
              capture: { delay: 0, x: 0, y: scrollable.bottom + (scrollable.scrollHeight - scrollable.height),
                width: scrollable.right, height: fh - scrollable.bottom },
            };
            regions.push(sw);
            const inner = {
              x: scrollable.left,
              y: scrollable.top,
              width: scrollable.scrollWidth,
              height: scrollable.scrollHeight
            };
            bgRegions.push({
              type: 'fill',
              fill: {
                x: sw.capture.x + sw.capture.width,
                y: sw.capture.y,
                width: Math.max(0, inner.width - scrollable.width),
                height: sw.capture.height
              },
              sample: {
                x: inner.x,
                y: sw.capture.y,
                width: scrollable.width,
                height: sw.capture.height
              }
            });
          }
          // NE region (right of scrollable, top part)
          if (hasRight) {
            const ne = {
              type: 'main',
              page: { elt: scroller, top: 0, left: scrollable.right, right: fw, bottom: scrollable.bottom },
              capture: { delay: 0, x: scrollable.right + (scrollable.scrollWidth - scrollable.width),
                y: 0, width: fw - scrollable.right, height: scrollable.bottom },
            };
            regions.push(ne);
            const inner = {
              x: scrollable.left,
              y: scrollable.top,
              width: scrollable.scrollWidth,
              height: scrollable.scrollHeight
            };
            const startY = ne.capture.y + ne.capture.height;
            bgRegions.push({
              type: 'fill',
              fill: {
                x: ne.capture.x,
                y: startY,
                width: ne.capture.width,
                height: Math.max(0, inner.y + inner.height - startY)
              },
              sample: {
                x: ne.capture.x,
                y: inner.y,
                width: ne.capture.width,
                height: Math.max(1, scrollable.bottom - inner.y)
              }
            });
          }
          // NW region (above/left of scrollable)
          const nw = {
            type: 'main',
            page: { elt: scroller, top: 0, left: 0, right: scrollable.right, bottom: scrollable.bottom },
            capture: { delay: 0, x: 0, y: 0, width: scrollable.right, height: scrollable.bottom },
          };
          regions.push(nw);
          // The inner scrollable region itself
          const innerRegion = {
            type: 'inner_elt',
            page: {
              elt: scrollable.elt,
              eltHeight: scrollable.height,
              eltWidth: scrollable.width,
              eltOffsetLeft: scrollable.left,
              eltOffsetTop: scrollable.top,
              top: 0, left: 0,
              right: scrollable.scrollWidth,
              bottom: scrollable.scrollHeight,
            },
            capture: {
              x: scrollable.left,
              y: scrollable.top,
              width: scrollable.scrollWidth,
              height: scrollable.scrollHeight,
            },
          };
          regions.push(innerRegion);

          const h = nw.capture.y + nw.capture.height;
          bgRegions.push({
            type: 'fill',
            fill: {
              x: 0,
              y: h,
              width: innerRegion.capture.x,
              height: Math.max(0, innerRegion.capture.y + innerRegion.capture.height - h)
            },
            sample: {
              x: 0,
              y: innerRegion.capture.y,
              width: innerRegion.capture.x,
              height: Math.max(1, nw.page.bottom - innerRegion.capture.y)
            }
          });
          bgRegions.push({
            type: 'fill',
            fill: {
              x: nw.capture.x + nw.capture.width,
              y: 0,
              width: Math.max(0, innerRegion.capture.width - scrollable.width),
              height: innerRegion.capture.y
            },
            sample: {
              x: innerRegion.capture.x,
              y: 0,
              width: scrollable.width,
              height: innerRegion.capture.y
            }
          });
          // Update overall dimensions to include inner scrollable overflow
          this.dimensions.fullWidth += Math.max(0, scrollable.scrollWidth - scrollable.width);
          this.dimensions.fullHeight += Math.max(0, scrollable.scrollHeight - scrollable.height);
        }
      } else {
        // No inner scrollable — single full-page region
        regions.push({
          type: 'main',
          page: { elt: scroller, top: 0, left: 0, right: fw, bottom: fh },
          capture: { x: 0, y: 0, width: fw, height: fh },
        });
      }

      this.regions = regions;
      this.bgRegions = bgRegions;
      this.canvasBg = ScrollFinder.bodyBg();
    }

    _setPositions() {
      const d = this.dimensions;
      const vw = d.windowWidth;
      const vh = d.windowHeight;
      const fw = d.fullWidth;
      const positions = [];

      this.regions.forEach((region) => {
        if (region.type === 'inner_frame') {
          positions.push({ isFrame: true });
          return;
        }

        const page = region.page;
        const WARMUP = region.type === 'main' ? 200 : 100;

        const clip = {
          x: page.left,
          y: page.top,
          width: Math.min(vw, page.right - page.left),
          height: Math.min(vh, page.bottom - page.top),
        };

        if (region.type !== 'main' && page.eltOffsetLeft != null) {
          clip.x += page.eltOffsetLeft;
          clip.y += page.eltOffsetTop;
          clip.width = page.eltWidth || clip.width;
          clip.height = page.eltHeight || clip.height;
        }

        if (clip.width === 0 || clip.height === 0) return;

        // Adjusted clip (skip warmup zone after first frame of region)
        const adjClip = { ...clip };
        const adjCapture = { ...region.capture };
        if (clip.height - WARMUP > 0 && region.capture.height - WARMUP > 0) {
          adjClip.y += WARMUP;
          adjClip.height -= WARMUP;
          adjCapture.y += WARMUP;
          adjCapture.height -= WARMUP;
        }

        const eltHeight = (region.type === 'inner_elt' && page.eltHeight) || vh;
        let stepHeight = eltHeight - (eltHeight > WARMUP ? WARMUP : 0);
        // Adjust for device pixel ratio boundary
        if (window.devicePixelRatio < 1) {
          stepHeight -= Math.ceil(1 / window.devicePixelRatio);
        } else {
          stepHeight -= Math.ceil(window.devicePixelRatio);
        }

        // Handle negative margin at bottom
        if (region.capture.bufferBottom) {
          const adjusted = stepHeight - region.capture.bufferBottom;
          if (adjusted > 10) stepHeight = adjusted;
        }

        const eltWidth = (region.type === 'inner_elt' && page.eltWidth) || vw;
        let scrollY = 0;

        while (scrollY < page.bottom) {
          const isFirst = scrollY === 0;
          const isLast = scrollY + eltHeight >= page.bottom;

          let scrollX = page.left;
          while (scrollX < fw) {
            positions.push({
              isMain: region.type === 'main',
              isFrame: false,
              isTopOfElt: isFirst,
              hideFixedHeader: !isFirst,
              elt: page.elt,
              scrollX,
              scrollY,
              clip: isFirst ? clip : adjClip,
              capture: isFirst ? region.capture : adjCapture,
              hideElts: !isLast && StyleManager.fixedAndSticky ? StyleManager.fixedAndSticky.fixed : undefined,
              index: positions.length,
            });
            scrollX += eltWidth;
          }

          if (isLast) break;
          scrollY += stepHeight;
        }
      });

      this.positions = positions;
      this.numPositions = positions.length;
    }

    popPosition(index) {
      return this.positions[index] || null;
    }
  }

  // ════════════════════════════════════════════════════════════════════════════
  // Scroll helper
  // ════════════════════════════════════════════════════════════════════════════

  function scrollTo(target, x, y) {
    if (target && typeof target.scrollTo === 'function') {
      target.scrollTo(x, y);
    } else if (target) {
      target.scrollLeft = x;
      target.scrollTop = y;
    }
  }

  function getScroll(target) {
    if (target === window || target === document.documentElement) {
      return { x: window.scrollX, y: window.scrollY };
    }
    if (target && target.scrollLeft != null) {
      return { x: target.scrollLeft, y: target.scrollTop };
    }
    return { x: 0, y: 0 };
  }

  // ════════════════════════════════════════════════════════════════════════════
  // Settle — minimal wait for rendering to commit
  // ════════════════════════════════════════════════════════════════════════════

  function settle(ms = 20) {
    return new Promise((resolve) => {
      setTimeout(() => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }, ms);
    });
  }

  // ════════════════════════════════════════════════════════════════════════════
  // Warmup — scroll to bottom then back to trigger lazy rendering
  // ════════════════════════════════════════════════════════════════════════════

  async function warmupPage(arrangements) {
    if (!arrangements.numPositions) return;
    const mainPositions = arrangements.positions.filter((p) => !p.isFrame);
    if (!mainPositions.length) return;

    const farthest = mainPositions.reduce((best, p) => p.scrollY > best.scrollY ? p : best);
    scrollTo(farthest.elt, farthest.scrollX, farthest.scrollY);
    await settle(40);
    scrollTo(farthest.elt, 0, 0);
    StyleManager.postWarmupHacks();
    await settle(60);
  }

  // ════════════════════════════════════════════════════════════════════════════
  // Capture state — held during the capture session
  // ════════════════════════════════════════════════════════════════════════════

  let captureState = null;

  function getFrameContextMetadata() {
    const isTopFrame = window.top === window;
    let frameRect = null;
    if (!isTopFrame) {
      try {
        const frameEl = window.frameElement;
        if (frameEl && typeof frameEl.getBoundingClientRect === 'function') {
          const rect = frameEl.getBoundingClientRect();
          frameRect = {
            left: Math.round(rect.left),
            top: Math.round(rect.top),
            width: Math.round(rect.width),
            height: Math.round(rect.height),
          };
        }
      } catch {
        frameRect = null;
      }
    }

    return {
      isTopFrame,
      frameUrl: window.location.href,
      frameRect,
    };
  }

  // ════════════════════════════════════════════════════════════════════════════
  // Message handler
  // ════════════════════════════════════════════════════════════════════════════

  chrome.runtime.onMessage.addListener((request, _sender, sendResponse) => {
    (async () => {
      // ── INIT ──────────────────────────────────────────────────────────────
      if (request?.type === 'SITESNAP_CAPTURE_INIT') {
        const payload = request?.payload || {};
        const settleMs = Math.max(0, Number(payload.settleMs || 20));
        const dominantFrameOffset = payload?.dominantFrameOffset && typeof payload.dominantFrameOffset === 'object'
          ? {
            x: Math.max(0, Number(payload.dominantFrameOffset.x || 0)),
            y: Math.max(0, Number(payload.dominantFrameOffset.y || 0)),
          }
          : { x: 0, y: 0 };

        // Build the entire capture plan upfront
        const arrangements = new Arrangements();

        // One-time CSS fixup
        StyleManager.init();
        StyleManager.initFixed(arrangements.dimensions.windowWidth, arrangements.dimensions.windowHeight);

        // Find scrollable container
        const scrollable = arrangements.getScrollable();

        // Handle inner scrollable element CSS
        if (scrollable.type === 'elt' && scrollable.elt) {
          StyleManager.add(scrollable.elt, { scrollBehavior: 'auto' });
          StyleManager.hideScrollbarsInner(scrollable.elt);
        }

        // Pre-compute all positions
        arrangements.calculate();

        // Snapshot fixed/sticky candidates once for deterministic position metadata.
        // Warmup page (triggers lazy rendering)
        await warmupPage(arrangements);

        // Snapshot fixed/sticky candidates once after warmup for per-frame reuse.
        const fixedSnapshot = StyleManager.collectFixedSnapshot(
          scrollable.type === 'elt' ? scrollable.elt : null
        );

        // Store state for the session
        captureState = {
          arrangements,
          settleMs,
          dominantFrameOffset,
          scrollableElt: scrollable.type === 'elt' ? scrollable.elt : null,
          fixedAndSticky: StyleManager.fixedAndSticky || null,
          fixedSnapshot
        };

        const dominantFrame = scrollable.type === 'frame'
          ? {
            frameUrl: scrollable.url || null,
            frameRect: {
              left: Math.max(0, Number(scrollable.left || 0)),
              top: Math.max(0, Number(scrollable.top || 0)),
              width: Math.max(0, Number(scrollable.width || 0)),
              height: Math.max(0, Number(scrollable.height || 0)),
            },
            captureOffset: {
              x: Math.max(0, Number(scrollable.left || 0)),
              y: Math.max(0, Number(scrollable.top || 0)),
            },
            tagName: scrollable.tagName || null
          }
          : null;
        const frameContext = getFrameContextMetadata();
        const frameCaptureMode = frameContext.isTopFrame
          ? (dominantFrame ? 'top-dominant-frame-candidate' : 'top-document')
          : 'frame-context';

        sendResponse({
          ok: true,
          data: {
            numPositions: arrangements.numPositions,
            fullWidth: arrangements.dimensions.fullWidth,
            fullHeight: arrangements.dimensions.fullHeight,
            viewportWidth: arrangements.dimensions.windowWidth,
            viewportHeight: arrangements.dimensions.windowHeight,
            dpr: window.devicePixelRatio || 1,
            canvasBg: arrangements.canvasBg,
            bgRegions: arrangements.bgRegions || [],
            scrollableType: scrollable.type,
            targetType: scrollable.type === 'elt' ? 'container' : 'document',
            targetSource: scrollable.type,
            dominantFrame,
            frameContext,
            frameCaptureMode,
          },
        });
        return;
      }

      // ── SCROLL ──────────────────────────────────────────────────────────────
      if (request?.type === 'SITESNAP_CAPTURE_SCROLL') {
        if (!captureState || !captureState.arrangements) {
          sendResponse({ ok: false, error: 'Capture not initialized.' });
          return;
        }

        const requestedIndex = Math.max(0, Number(request?.payload?.index || 0));
        const position = captureState.arrangements.popPosition(requestedIndex);

        if (!position) {
          sendResponse({ ok: true, data: { done: true } });
          return;
        }

        if (position.isFrame) {
          sendResponse({
            ok: true,
            data: { isFrame: true, x: 0, y: 0, capture: { x: 0, y: 0, width: 0, height: 0 } },
          });
          return;
        }

        // Reset per-frame fixed/sticky overrides before preparing the next frame.
        StyleManager.popAllFixed();

        // Restore previously hidden elements
        if (captureState.hiddenElts) {
          captureState.hiddenElts.forEach(({ el, saved }) => {
            el.style.opacity = saved.opacity;
            el.style.visibility = saved.visibility;
          });
          captureState.hiddenElts = null;
        }

        // Hide elements for this frame if instructed (prevents fixed-element duplication on horizontal capture)
        if (position.hideElts && position.hideElts.length > 0) {
          captureState.hiddenElts = position.hideElts.map((el) => {
            const saved = { opacity: el.style.opacity, visibility: el.style.visibility };
            el.style.opacity = '0';
            el.style.setProperty('opacity', '0', 'important');
            el.style.visibility = 'hidden';
            el.style.setProperty('visibility', 'hidden', 'important');
            return { el, saved };
          });
        }

        const yAdjust = Number(position.yAdjust || 0);
        const targetX = Math.max(0, Number(position.scrollX || 0));
        const targetY = Math.max(0, Number(position.scrollY || 0) + yAdjust);
        const before = getScroll(position.elt);
        const alreadyAtTarget = Math.abs(before.x - targetX) <= 1 && Math.abs(before.y - targetY) <= 1;

        // Scroll to position unless already aligned (micro fast-path).
        if (!alreadyAtTarget) {
          scrollTo(position.elt, targetX, targetY);
        }

        // Minimal settle — 20ms + double rAF
        const settleMs = Math.max(0, Number(captureState?.settleMs || 20));
        await settle(settleMs);

        let actual = getScroll(position.elt);
        // Some pages resist the first jump to top; retry once to avoid missing header rows.
        if (!alreadyAtTarget && position.scrollY === 0 && actual.y > 2) {
          scrollTo(position.elt, position.scrollX, yAdjust);
          await settle(settleMs * 2);
          actual = getScroll(position.elt);
        }
        const actualY = Math.max(0, actual.y - yAdjust);

        // Apply fixed/sticky/frame-header policy for this frame right before capture.
        StyleManager.updateFixed(
          captureState.scrollableElt,
          position.isTopOfElt === true,
          captureState.arrangements.dimensions.nonadjustedFullHeight,
          captureState.arrangements.dimensions.nonadjustedFullWidth,
          {
            hideFixedHeader: position.hideFixedHeader === true,
            snapshot: captureState.fixedSnapshot
          }
        );

        const frameOffset = captureState?.dominantFrameOffset || { x: 0, y: 0 };
        const offsetX = Math.max(0, Number(frameOffset.x || 0));
        const offsetY = Math.max(0, Number(frameOffset.y || 0));
        const clip = position?.clip && typeof position.clip === 'object'
          ? {
            ...position.clip,
            x: Math.max(0, Number(position.clip.x || 0)) + offsetX,
            y: Math.max(0, Number(position.clip.y || 0)) + offsetY,
          }
          : position?.clip;
        const capture = position?.capture && typeof position.capture === 'object'
          ? {
            ...position.capture,
            x: Math.max(0, Number(position.capture.x || 0)) + offsetX,
            y: Math.max(0, Number(position.capture.y || 0)) + offsetY,
          }
          : position?.capture;

        const shouldCheckHeightChange = (
          !captureState.arrangements.addedHeightChange
          && position.isMain
          && (position.index === 1 || position.index === 2)
          && position.scrollY > 0
        );
        if (shouldCheckHeightChange) {
          const currentDimensions = captureState.arrangements._getDimensions();
          const heightDelta = Math.ceil(
            currentDimensions.nonadjustedFullHeight - captureState.arrangements.dimensions.nonadjustedFullHeight
          );
          if (heightDelta < 0) {
            captureState.arrangements.addPageHeightChange(position, heightDelta);
            sendResponse({
              ok: true,
              data: {
                skipCapture: true,
                reason: 'height-change-adjustment',
                totalPositions: captureState.arrangements.numPositions,
                remainingPositions: captureState.arrangements.positions.length,
              },
            });
            return;
          }
        }

        sendResponse({
          ok: true,
          data: {
            x: actual.x,
            y: actualY + offsetY,
            scrollX: position.scrollX,
            scrollY: position.scrollY,
            clip,
            capture,
            isMain: position.isMain,
            isTopOfElt: position.isTopOfElt,
            hideFixedHeader: position.hideFixedHeader === true,
            index: requestedIndex,
            totalPositions: captureState.arrangements.numPositions,
            remainingPositions: Math.max(0, captureState.arrangements.numPositions - (requestedIndex + 1)),
          },
        });
        return;
      }

      // ── RESTORE ──────────────────────────────────────────────────────────────
      if (request?.type === 'SITESNAP_CAPTURE_RESTORE') {
        if (captureState && captureState.hiddenElts) {
          captureState.hiddenElts.forEach(({ el, saved }) => {
            el.style.opacity = saved.opacity;
            el.style.visibility = saved.visibility;
          });
          captureState.hiddenElts = null;
        }
        StyleManager.popAll();
        StyleManager.popAllFixed();

        if (captureState?.arrangements) {
          window.scrollTo(captureState.arrangements.origWindowX, captureState.arrangements.origWindowY);
        }

        captureState = null;
        sendResponse({ ok: true, data: { restored: true } });
        return;
      }

      sendResponse({ ok: false, error: 'Unknown capture message type.' });
    })().catch((error) => {
      sendResponse({ ok: false, error: error?.message || 'Capture content script error.' });
    });

    return true; // keep sendResponse channel open for async
  });
})();
