/**
 * Bottom Translucent Timeline Slider & Playback HUD
 * Scrub smoothly from 1977 (Voyager launch era) through 2035 (Europa Clipper / JUICE / MMX arrivals),
 * with LIVE NOW snap, variable playback speeds, and milestone tick pips for the selected mission.
 */

import { dateToJd, jdToDate } from '../engine/scale.js';

export const MIN_JD = dateToJd('1977-08-01T00:00:00Z');
export const MAX_JD = dateToJd('2035-12-31T00:00:00Z');

const SPEEDS = [
  { label: '1× Live', daysPerSec: 1 / 86400 },
  { label: '1d / s', daysPerSec: 1 },
  { label: '15d / s', daysPerSec: 15 },
  { label: '90d / s', daysPerSec: 90 },
  { label: '1yr / s', daysPerSec: 365.25 },
];

export class TimelineBar {
  constructor(rootEl, { initialJd, onChangeJd }) {
    this.rootEl = rootEl;
    this.jd = initialJd;
    this.onChangeJd = onChangeJd;
    this.playing = false;
    this.direction = 1;
    this.speedIndex = 2; // 15d/s default when Play pressed

    this._render();
  }

  _render() {
    this.rootEl.innerHTML = `
      <div class="timeline-controls">
        <button type="button" class="tl-btn" id="tl-rev" title="Toggle Reverse">◀◀</button>
        <button type="button" class="tl-btn tl-btn--play" id="tl-play" title="Play / Pause Simulation">▶</button>
        <button type="button" class="tl-btn" id="tl-speed" title="Cycle Simulation Speed">${SPEEDS[this.speedIndex].label}</button>
        <button type="button" class="tl-btn tl-btn--live" id="tl-now" title="Jump to Current UTC Time">LIVE</button>
      </div>

      <div class="timeline-scrubber">
        <div class="timeline-markers" id="tl-markers"></div>
        <input
          id="tl-range"
          type="range"
          min="${MIN_JD}"
          max="${MAX_JD}"
          step="0.25"
          value="${this.jd}"
          aria-label="Solar System Epoch Timeline"
        />
        <div class="timeline-ticks">
          <span>1977</span>
          <span>1990</span>
          <span>2005</span>
          <span>2015</span>
          <span>2026</span>
          <span>2035</span>
        </div>
      </div>

      <div class="timeline-readout">
        <div class="timeline-date mono" id="tl-date"></div>
        <div class="timeline-jd mono" id="tl-jd"></div>
      </div>
    `;

    this.playBtn = this.rootEl.querySelector('#tl-play');
    this.revBtn = this.rootEl.querySelector('#tl-rev');
    this.speedBtn = this.rootEl.querySelector('#tl-speed');
    this.nowBtn = this.rootEl.querySelector('#tl-now');
    this.rangeEl = this.rootEl.querySelector('#tl-range');
    this.markersEl = this.rootEl.querySelector('#tl-markers');
    this.dateEl = this.rootEl.querySelector('#tl-date');
    this.jdEl = this.rootEl.querySelector('#tl-jd');

    this.playBtn.addEventListener('click', () => this.togglePlay());
    this.revBtn.addEventListener('click', () => {
      this.direction *= -1;
      this.revBtn.classList.toggle('is-active', this.direction < 0);
    });
    this.speedBtn.addEventListener('click', () => {
      this.speedIndex = (this.speedIndex + 1) % SPEEDS.length;
      this.speedBtn.textContent = SPEEDS[this.speedIndex].label;
    });
    this.nowBtn.addEventListener('click', () => {
      this.playing = false;
      this._syncPlayButton();
      this.setJd(dateToJd(new Date()), true);
    });
    this.rangeEl.addEventListener('input', (e) => {
      this.setJd(Number(e.target.value), true);
    });

    this._updateReadout();
  }

  togglePlay() {
    this.playing = !this.playing;
    this._syncPlayButton();
  }

  _syncPlayButton() {
    this.playBtn.textContent = this.playing ? '❚❚' : '▶';
    this.playBtn.classList.toggle('is-active', this.playing);
  }

  setJd(newJd, emit = false) {
    this.jd = Math.max(MIN_JD, Math.min(MAX_JD, newJd));
    this.rangeEl.value = String(this.jd);
    this._updateReadout();
    if (emit && this.onChangeJd) this.onChangeJd(this.jd);
  }

  step(deltaSec) {
    if (!this.playing) return false;
    const rate = SPEEDS[this.speedIndex].daysPerSec * this.direction;
    let next = this.jd + rate * deltaSec;
    if (next > MAX_JD) {
      next = MAX_JD;
      this.playing = false;
      this._syncPlayButton();
    } else if (next < MIN_JD) {
      next = MIN_JD;
      this.playing = false;
      this._syncPlayButton();
    }
    this.setJd(next, false);
    return true;
  }

  setMilestones(milestones = [], accent = '#38bdf8') {
    this.markersEl.innerHTML = '';
    for (const m of milestones) {
      const mJd = dateToJd(m.date);
      if (mJd < MIN_JD || mJd > MAX_JD) continue;
      const pct = ((mJd - MIN_JD) / (MAX_JD - MIN_JD)) * 100;
      const pip = document.createElement('button');
      pip.type = 'button';
      pip.className = 'tl-pip';
      pip.style.left = `${pct}%`;
      pip.style.background = accent;
      pip.title = `${m.date} — ${m.title}`;
      pip.addEventListener('click', () => this.setJd(mJd, true));
      this.markersEl.appendChild(pip);
    }
  }

  _updateReadout() {
    const d = jdToDate(this.jd);
    this.dateEl.textContent = d.toISOString().slice(0, 10) + ' UTC';
    this.jdEl.textContent = `JD ${this.jd.toFixed(1)}`;
    const isNearNow = Math.abs(this.jd - dateToJd(new Date())) < 2;
    this.nowBtn.classList.toggle('is-live', isNearNow);
  }
}
