// Tuner ------------------------------------------------------------------------
// Listens to the microphone, finds a steady pitch (pitch.js) and shows how far it is
// from the target string or note (tuning.js): a big note readout, the pitch trace of
// the last few seconds, and string chips that light up and can lock the target.

import { detectPitch, PitchStabilizer } from "./pitch.js";
import * as settings from "./settings.js";
import { closeness, findTarget, instrumentStrings, INSTRUMENTS, microphoneName, noteParts, pegDirection, PitchTrace, TUNING } from "./tuning.js";

const SETTINGS = {
    fftSize: 4096, // samples; several periods of the lowest bass string
    analyzeIntervalMs: 50, // 20 measurements per second
};

const TRACE = {
    rangeCents: 50, // the trace shows this far above and below the target; further is drawn at the edge
    padding: 12, // px above and below the range, so the line is not cut at the edge
    headSpace: 22, // px right of the newest reading, room for its dot
    lineWidth: 2.25, // px
};

// Microphone --------------------------------------------------------------------

class Tuner {
    constructor(onUpdate) {
        this.onUpdate = onUpdate;
        this.strings = [];
        this.lockedString = null;
        this.stabilizer = new PitchStabilizer();
        this.audio = null;
        this.microphone = ""; // name of the microphone listened to, so a silent one can be spotted
        // Bumped by stop(), so a start() still waiting for the microphone can tell it was cancelled
        this.generation = 0;
        this.pending = null; // the generation a start() is waiting in
    }

    setStrings(strings) {
        this.strings = strings;
        this.lockedString = null;
    }

    async start() {
        if (this.audio || this.pending === this.generation) return;
        const generation = this.generation;
        this.pending = generation;
        // Made and resumed now, while the tap that opened the tuner still counts as a user
        // gesture: made after the permission prompt, phone browsers keep it suspended and
        // the analyser hears only silence
        const context = new AudioContext();
        context.resume().catch(() => {});
        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                // Browser voice processing treats a held note as noise and fades it out
                audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
            });
            if (generation !== this.generation) {
                // Left the tuner before the reader answered the permission prompt
                stream.getTracks().forEach((track) => track.stop());
                context.close().catch(() => {});
                return;
            }
            const analyser = context.createAnalyser();
            analyser.fftSize = SETTINGS.fftSize;
            context.createMediaStreamSource(stream).connect(analyser);
            this.stabilizer.reset();
            this.audio = { stream, context, analyser, buffer: new Float32Array(analyser.fftSize) };
            this.microphone = microphoneName(stream.getAudioTracks()[0]?.label);
            this.timer = setInterval(() => this.analyze(), SETTINGS.analyzeIntervalMs);
            this.onUpdate({ listening: true, target: null });
        } catch (error) {
            console.error("Unable to start tuner:", error);
            context.close().catch(() => {});
            this.pending = null;
            this.onUpdate({ listening: false, target: null });
        }
    }

    stop() {
        this.generation += 1;
        if (!this.audio) return;
        clearInterval(this.timer);
        this.audio.stream.getTracks().forEach((track) => track.stop());
        this.audio.context.close().catch(() => {});
        this.audio = null;
        this.onUpdate({ listening: false, target: null });
    }

    analyze() {
        const { analyser, buffer, context } = this.audio;
        analyser.getFloatTimeDomainData(buffer);
        const frequency = this.stabilizer.push(detectPitch(buffer, context.sampleRate), performance.now());
        const target = frequency === null ? null : findTarget(frequency, this.strings, this.lockedString);
        this.onUpdate({ listening: true, target });
    }
}

// Pitch trace -------------------------------------------------------------------

/** Draws the trace runs on the canvas, scrolling with time; colours come from the theme. */
function drawTrace(canvas, runs, now, live) {
    const ratio = window.devicePixelRatio || 1;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
    }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const style = getComputedStyle(canvas);
    const color = (name) => style.getPropertyValue(name).trim();
    const font = color("--font");

    const plotWidth = width - TRACE.headSpace;
    const x = (time) => plotWidth - ((now - time) / TUNING.traceMs) * plotWidth;
    const y = (cents) => {
        const clamped = Math.max(-TRACE.rangeCents, Math.min(TRACE.rangeCents, cents));
        return height / 2 - (clamped / TRACE.rangeCents) * (height / 2 - TRACE.padding);
    };

    // In-tune band, centre line and quarter lines
    const bandTop = y(TUNING.inTuneCents);
    const bandBottom = y(-TUNING.inTuneCents);
    ctx.fillStyle = color("--tune-band");
    ctx.fillRect(0, bandTop, width, bandBottom - bandTop);
    ctx.lineWidth = 1;
    ctx.strokeStyle = color("--tune-grid");
    ctx.setLineDash([2, 4]);
    for (const cents of [-TRACE.rangeCents, -TRACE.rangeCents / 2, TRACE.rangeCents / 2, TRACE.rangeCents]) {
        ctx.beginPath();
        ctx.moveTo(0, Math.round(y(cents)) + 0.5);
        ctx.lineTo(width, Math.round(y(cents)) + 0.5);
        ctx.stroke();
    }
    ctx.setLineDash([]);

    ctx.font = `11px ${font}`;

    // The line of each run: amber, green where it lies in the band
    const path = (run) => {
        const line = new Path2D();
        run.points.forEach((point, i) => {
            const px = x(point.time);
            const py = y(point.cents);
            if (i === 0) {
                line.moveTo(px, py);
                return;
            }
            // Through the midpoints, so the 20 readings a second read as one smooth line
            const previous = run.points[i - 1];
            const mx = (x(previous.time) + px) / 2;
            const my = (y(previous.cents) + py) / 2;
            line.quadraticCurveTo(x(previous.time), y(previous.cents), mx, my);
            if (i === run.points.length - 1) line.lineTo(px, py);
        });
        return line;
    };
    ctx.lineWidth = TRACE.lineWidth;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    for (const run of runs) {
        const line = path(run);
        ctx.strokeStyle = color("--tune-line");
        ctx.stroke(line);
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, bandTop - TRACE.lineWidth / 2, width, bandBottom - bandTop + TRACE.lineWidth);
        ctx.clip();
        ctx.strokeStyle = color("--tune-good");
        ctx.stroke(line);
        ctx.restore();

        // Which note the run was measured against, where it starts
        const first = run.points[0];
        const labelY = y(first.cents);
        ctx.fillStyle = color("--comment");
        ctx.fillText(run.name.replace("#", "♯"), Math.max(4, x(first.time) + 4), labelY > height / 2 ? labelY - 8 : labelY + 18);
    }

    // The newest reading, while the note still sounds
    const last = runs.at(-1)?.points.at(-1);
    if (live && last) {
        const state = closeness(last.cents);
        const dot = state === "good" ? color("--tune-good") : color("--tune-line");
        const hx = x(last.time);
        const hy = y(last.cents);
        if (state === "good") {
            ctx.fillStyle = color("--tune-band");
            ctx.beginPath();
            ctx.arc(hx, hy, 11, 0, 2 * Math.PI);
            ctx.fill();
        }
        ctx.fillStyle = dot;
        ctx.beginPath();
        ctx.arc(hx, hy, 4.5, 0, 2 * Math.PI);
        ctx.fill();
    }
}

// Page --------------------------------------------------------------------------

const instrumentRow = document.getElementById("tuner-instruments");
const instrumentChips = instrumentRow.querySelectorAll(".instrument");
const note = document.getElementById("tuner-note");
const cents = document.getElementById("tuner-cents");
const hint = document.getElementById("tuner-hint");
const canvas = document.getElementById("tuner-trace");
const stringRow = document.getElementById("tuner-strings");
const status = document.getElementById("tuner-status");
const statusState = status.querySelector(".state");
const statusMicrophone = status.querySelector(".microphone");

const HINTS = {
    strings: { tighten: "Přitáhni", loosen: "Povol", none: "Naladěno" },
    chromatic: { tighten: "Nízko", loosen: "Vysoko", none: "Naladěno" },
};

/** Fills a note readout or string chip: letter, a raised sharp and a lowered octave. */
function showNote(element, name) {
    const { letter, sharp, octave } = name ? noteParts(name) : { letter: "-", sharp: false, octave: "" };
    element.querySelector(".letter").textContent = letter;
    element.querySelector(".sharp").textContent = sharp ? "♯" : "";
    element.querySelector(".octave").textContent = octave;
}

function noteSpans() {
    return ["letter", "sharp", "octave"].map((part) => {
        const span = document.createElement("span");
        span.className = part;
        return span;
    });
}

/** Wires the tuner page of the settings menu; the menu starts and stops it as the page is shown and left. */
export function setupTuner() {
    const trace = new PitchTrace();
    let instrument = INSTRUMENTS[settings.getInstrument()] ? settings.getInstrument() : "guitar";
    let listening = false;
    let lastTarget = null;
    let frame = null;

    const tuner = new Tuner(update);

    function render() {
        const now = performance.now();
        const live = lastTarget !== null && now - trace.lastTime <= TUNING.traceGapMs;
        drawTrace(canvas, trace.visible(now), now, live);
        frame = listening ? requestAnimationFrame(render) : null;
    }

    function showLock() {
        for (const [index, chip] of [...stringRow.children].entries()) {
            chip.setAttribute("aria-pressed", String(tuner.lockedString === index));
        }
        const locked = tuner.strings[tuner.lockedString];
        statusState.textContent = !listening
            ? "Mikrofon je vypnutý"
            : locked ? `Poslouchám jen strunu ${locked.name.replace("#", "♯")}` : "Poslouchám";
        statusMicrophone.textContent = listening ? tuner.microphone : "";
        statusMicrophone.title = statusMicrophone.textContent;
    }

    function update({ listening: nowListening, target }) {
        if (nowListening !== listening) {
            listening = nowListening;
            status.classList.toggle("listening", listening);
            if (listening && frame === null) frame = requestAnimationFrame(render);
            if (!listening) trace.clear();
        }
        lastTarget = target;
        if (target) trace.push(performance.now(), target.name, target.cents);

        const state = target ? closeness(target.cents) : "";
        showNote(note, target?.name);
        note.dataset.closeness = state;
        cents.textContent = target ? `${target.cents > 0 ? "+" : target.cents < 0 ? "−" : "±"}${Math.abs(target.cents)} ¢` : "";
        hint.textContent = target
            ? HINTS[tuner.strings.length ? "strings" : "chromatic"][pegDirection(target.cents)]
            : listening ? "Zahraj tón" : "";
        hint.dataset.closeness = state;

        for (const [index, chip] of [...stringRow.children].entries()) {
            const heard = target?.string === index;
            chip.classList.toggle("heard", heard);
            chip.dataset.closeness = heard ? state : "";
        }
        showLock();
    }

    function chooseInstrument(name) {
        instrument = name;
        settings.setInstrument(name);
        for (const chip of instrumentChips) {
            chip.setAttribute("aria-pressed", String(chip.dataset.instrument === name));
        }
        tuner.setStrings(instrumentStrings(name));
        stringRow.replaceChildren(...tuner.strings.map(({ name: stringName }, index) => {
            const chip = document.createElement("button");
            chip.type = "button";
            chip.className = "string";
            chip.append(...noteSpans());
            showNote(chip, stringName);
            chip.setAttribute("aria-label", `Struna ${stringName.replace("#", "♯")}`);
            chip.addEventListener("click", () => {
                tuner.lockedString = tuner.lockedString === index ? null : index;
                showLock();
            });
            return chip;
        }));
        stringRow.classList.toggle("hidden", !tuner.strings.length);
        trace.clear();
        showLock();
    }

    for (const chip of instrumentChips) {
        chip.addEventListener("click", () => chooseInstrument(chip.dataset.instrument));
    }

    // Fades the edges of the instrument row that have chips hidden past them
    function showScrollEdges() {
        const { scrollLeft, scrollWidth, clientWidth } = instrumentRow;
        instrumentRow.classList.toggle("more-before", scrollLeft > 1);
        instrumentRow.classList.toggle("more-after", scrollLeft + clientWidth < scrollWidth - 1);
    }
    instrumentRow.addEventListener("scroll", showScrollEdges, { passive: true });
    // Also runs when the page is shown, since a hidden row has no width
    new ResizeObserver(showScrollEdges).observe(instrumentRow);
    chooseInstrument(instrument);
    update({ listening: false, target: null });

    return {
        start: () => {
            instrumentRow.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
            // Draws the empty trace now the page is shown; while listening it keeps drawing
            if (frame === null) frame = requestAnimationFrame(render);
            tuner.start();
        },
        stop: () => tuner.stop(),
    };
}
