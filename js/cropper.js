/**
 * Interactive pointer-driven face cropper
 * Supports drag-to-move, 4 corner + 4 edge resize handles, aspect locking,
 * 90-degree rotation, keyboard nudging, and oval face framing guides.
 */

export class FaceCropper {
  constructor(stageEl, canvasEl, boxEl, onChange) {
    this.stageEl = stageEl;
    this.canvasEl = canvasEl;
    this.boxEl = boxEl;
    this.onChange = onChange;

    this.img = null;
    this.rotation = 0; // 0, 90, 180, 270
    this.aspect = 1; // 1 = square, 0.8 = portrait 4:5, null = free
    this.crop = { x: 0.19, y: 0.12, w: 0.62, h: 0.62 };
    this.displayRect = { left: 0, top: 0, width: 1, height: 1 };

    this.dragState = null;
    this._bindEvents();
  }

  _bindEvents() {
    this.boxEl.addEventListener('pointerdown', (e) => this._onPointerDown(e));
    window.addEventListener('pointermove', (e) => this._onPointerMove(e));
    window.addEventListener('pointerup', () => this._onPointerUp());
    window.addEventListener('resize', () => this.render());

    this.boxEl.setAttribute('tabindex', '0');
    this.boxEl.addEventListener('keydown', (e) => this._onKeyDown(e));
  }

  setImage(img, initialCrop = null) {
    this.img = img;
    this.rotation = 0;
    if (initialCrop) {
      this.crop = this._clampCrop({ ...initialCrop });
    } else {
      this.crop = { x: 0.19, y: 0.12, w: 0.62, h: 0.62 };
    }
    this.render();
    this._notify();
  }

  setCrop(cropNorm) {
    this.crop = this._clampCrop({ ...cropNorm });
    this._positionBox();
    this._notify();
  }

  setAspect(aspect) {
    this.aspect = aspect;
    if (aspect && this.img) {
      const { width: iw, height: ih } = this._rotatedDimensions();
      const targetRatio = aspect; // desired px width / px height
      const imgRatio = iw / ih;
      let cx = this.crop.x + this.crop.w / 2;
      let cy = this.crop.y + this.crop.h / 2;
      let w = this.crop.w;
      let h = (w * imgRatio) / targetRatio;
      if (h > 0.94) {
        h = 0.94;
        w = (h * targetRatio) / imgRatio;
      }
      if (w > 0.94) {
        w = 0.94;
        h = (w * imgRatio) / targetRatio;
      }
      this.crop = this._clampCrop({ x: cx - w / 2, y: cy - h / 2, w, h });
      this._positionBox();
      this._notify();
    }
  }

  rotate(deltaDeg = 90) {
    this.rotation = (this.rotation + deltaDeg + 360) % 360;
    this.render();
    if (this.aspect) this.setAspect(this.aspect);
    else this._notify();
  }

  scaleCrop(factor) {
    if (!this.img) return;
    const cx = this.crop.x + this.crop.w / 2;
    const cy = this.crop.y + this.crop.h / 2;
    let w = this.crop.w * factor;
    let h = this.crop.h * factor;
    const minSize = 0.18;
    if (w < minSize || h < minSize) {
      const bump = minSize / Math.min(w, h);
      w *= bump;
      h *= bump;
    }
    if (w > 1 || h > 1) {
      const shrink = 1 / Math.max(w, h);
      w *= shrink;
      h *= shrink;
    }
    this.crop = this._clampCrop({ x: cx - w / 2, y: cy - h / 2, w, h });
    this._positionBox();
    this._notify();
  }

  getState() {
    return {
      crop: { ...this.crop },
      rotation: this.rotation,
      aspect: this.aspect,
    };
  }

  _rotatedDimensions() {
    if (!this.img) return { width: 1, height: 1 };
    const nw = this.img.naturalWidth || this.img.width;
    const nh = this.img.naturalHeight || this.img.height;
    return this.rotation % 180 !== 0 ? { width: nh, height: nw } : { width: nw, height: nh };
  }

  render() {
    if (!this.img) return;
    const stageRect = this.stageEl.getBoundingClientRect();
    const maxW = Math.max(240, stageRect.width);
    const maxH = Math.max(260, stageRect.height);

    const { width: rw, height: rh } = this._rotatedDimensions();
    const scale = Math.min(maxW / rw, maxH / rh);
    const drawW = Math.round(rw * scale);
    const drawH = Math.round(rh * scale);

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvasEl.width = drawW * dpr;
    this.canvasEl.height = drawH * dpr;
    this.canvasEl.style.width = `${drawW}px`;
    this.canvasEl.style.height = `${drawH}px`;

    const ctx = this.canvasEl.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, drawW, drawH);

    ctx.save();
    ctx.translate(drawW / 2, drawH / 2);
    ctx.rotate((this.rotation * Math.PI) / 180);
    const nw = this.img.naturalWidth || this.img.width;
    const nh = this.img.naturalHeight || this.img.height;
    ctx.drawImage(this.img, (-nw * scale) / 2, (-nh * scale) / 2, nw * scale, nh * scale);
    ctx.restore();

    const offsetLeft = (stageRect.width - drawW) / 2;
    const offsetTop = (stageRect.height - drawH) / 2;
    this.displayRect = { left: offsetLeft, top: offsetTop, width: drawW, height: drawH };

    this.canvasEl.style.left = `${offsetLeft}px`;
    this.canvasEl.style.top = `${offsetTop}px`;
    this._positionBox();
  }

  _positionBox() {
    const { left, top, width, height } = this.displayRect;
    this.boxEl.style.left = `${left + this.crop.x * width}px`;
    this.boxEl.style.top = `${top + this.crop.y * height}px`;
    this.boxEl.style.width = `${this.crop.w * width}px`;
    this.boxEl.style.height = `${this.crop.h * height}px`;
  }

  _onPointerDown(e) {
    if (!this.img) return;
    const handle = e.target.dataset.handle || 'move';
    e.preventDefault();
    this.boxEl.focus();
    this.dragState = {
      handle,
      startX: e.clientX,
      startY: e.clientY,
      startCrop: { ...this.crop },
    };
  }

  _onPointerMove(e) {
    if (!this.dragState) return;
    const { handle, startX, startY, startCrop } = this.dragState;
    const dx = (e.clientX - startX) / this.displayRect.width;
    const dy = (e.clientY - startY) / this.displayRect.height;

    let { x, y, w, h } = startCrop;
    const min = 0.16;

    if (handle === 'move') {
      x = Math.max(0, Math.min(1 - w, x + dx));
      y = Math.max(0, Math.min(1 - h, y + dy));
      this.crop = { x, y, w, h };
    } else {
      let left = x;
      let top = y;
      let right = x + w;
      let bottom = y + h;

      if (handle.includes('l')) left = Math.max(0, Math.min(right - min, left + dx));
      if (handle.includes('r')) right = Math.min(1, Math.max(left + min, right + dx));
      if (handle.includes('t')) top = Math.max(0, Math.min(bottom - min, top + dy));
      if (handle.includes('b')) bottom = Math.min(1, Math.max(top + min, bottom + dy));

      w = right - left;
      h = bottom - top;

      if (this.aspect) {
        const { width: iw, height: ih } = this._rotatedDimensions();
        const imgRatio = iw / ih;
        if (handle.includes('l') || handle.includes('r')) {
          h = (w * imgRatio) / this.aspect;
        } else {
          w = (h * this.aspect) / imgRatio;
        }
        if (handle.includes('t')) top = bottom - h;
        if (handle.includes('l')) left = right - w;
      }

      this.crop = this._clampCrop({ x: left, y: top, w, h });
    }

    this._positionBox();
    this._notify();
  }

  _onPointerUp() {
    this.dragState = null;
  }

  _onKeyDown(e) {
    const step = e.shiftKey ? 0.04 : 0.015;
    let moved = false;
    if (e.key === 'ArrowLeft') { this.crop.x -= step; moved = true; }
    if (e.key === 'ArrowRight') { this.crop.x += step; moved = true; }
    if (e.key === 'ArrowUp') { this.crop.y -= step; moved = true; }
    if (e.key === 'ArrowDown') { this.crop.y += step; moved = true; }
    if (moved) {
      e.preventDefault();
      this.crop = this._clampCrop(this.crop);
      this._positionBox();
      this._notify();
    }
  }

  _clampCrop(c) {
    const min = 0.14;
    let w = Math.max(min, Math.min(1, c.w));
    let h = Math.max(min, Math.min(1, c.h));
    let x = Math.max(0, Math.min(1 - w, c.x));
    let y = Math.max(0, Math.min(1 - h, c.y));
    return { x, y, w, h };
  }

  _notify() {
    if (typeof this.onChange === 'function') {
      this.onChange(this.getState());
    }
  }
}
