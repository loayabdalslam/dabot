"""Local TTS sidecar for OutboxAgents (Dabot) meetings & voice calls.

Primary model:
  - oddadmix/tiny-voca-neural-egyptian-code-switching (Egyptian Arabic + English code-switching, voices: arzcs_female, arzcs_male)

Fallback (when espeak-ng-arz binary is not compiled on host):
  - Seamless mixed-language segmenter using tiny-voca-arabic + tiny-voca-english ONNX on CPU.

POST /speak  {text, lang: "en"|"ar"|"auto", voice, speed, pitch, pitch_range} -> audio/wav (24 kHz)
GET  /health, GET /voices
"""
import io
import json
import os
import re
import sys
import threading
import wave

os.environ.setdefault("PYTHONUTF8", "1")
os.environ.setdefault("CATT_THREADS", "2")

import numpy as np
import onnxruntime as ort
import uvicorn
from fastapi import FastAPI, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel

ROOT = os.path.dirname(os.path.abspath(__file__))
MODELS = os.path.join(os.path.dirname(ROOT), "models")
ARZCS_DIR = os.path.join(MODELS, "tiny-voca-neural-egyptian-code-switching")
EN_DIR = os.path.join(MODELS, "tiny-voca-english")
AR_DIR = os.path.join(MODELS, "tiny-voca-arabic")
AR_FRONT = os.path.join(MODELS, "tiny-voca-arabic-frontend")

RATE = 24000
LOCK = threading.Lock()

# Try loading oddadmix/tiny-voca-neural-egyptian-code-switching if espeak-ng-arz is available
TVN_MODEL = None
TVN_MODULE = None
TVN_ERROR = ""
ARZCS_VOICES = ["arzcs_female", "arzcs_male"]


def _try_load_tvn():
    global TVN_MODEL, TVN_MODULE, TVN_ERROR
    ckpt = os.path.join(ARZCS_DIR, "tiny-voca-neural-egyptian-code-switching.pt")
    if not os.path.isfile(ckpt):
        TVN_ERROR = "checkpoint not found"
        return
    espeak_root = os.environ.get("ARZ_ESPEAK_ROOT", "")
    espeak_bin = os.path.join(espeak_root, "src", "espeak-ng") if espeak_root else ""
    espeak_exe = os.path.join(espeak_root, "src", "espeak-ng.exe") if espeak_root else ""
    if not (espeak_root and (os.path.isfile(espeak_bin) or os.path.isfile(espeak_exe))):
        TVN_ERROR = "ARZ_ESPEAK_ROOT not configured (using pure-Python code-switching fallback)"
        return
    try:
        os.environ["DIZIONE_DATA"] = os.path.join(ARZCS_DIR, "phonemizer")
        sys.path.insert(0, os.path.join(ARZCS_DIR, "code"))
        import tiny_voca_neural as tvn  # type: ignore
        TVN_MODEL = tvn.load(ckpt, device="cpu")
        TVN_MODULE = tvn
    except Exception as exc:  # noqa: BLE001
        TVN_ERROR = str(exc)
        TVN_MODEL = None
        TVN_MODULE = None


_try_load_tvn()

# Pure-Python ONNX fallback (works on Windows/macOS/Linux with zero C++ compilation)
if os.path.isdir(EN_DIR) and os.path.isdir(AR_DIR):
    os.environ.setdefault("DIZIONE_DATA", os.path.join(EN_DIR, "phonemizer"))
    sys.path.insert(0, os.path.join(EN_DIR, "code"))
    sys.path.insert(0, AR_FRONT)
elif os.path.isdir(ARZCS_DIR):
    os.environ.setdefault("DIZIONE_DATA", os.path.join(ARZCS_DIR, "phonemizer"))
    sys.path.insert(0, os.path.join(ARZCS_DIR, "code"))


def _session(path: str) -> ort.InferenceSession:
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = int(os.environ.get("TTS_THREADS", "2"))
    return ort.InferenceSession(path, opts, providers=["CPUExecutionProvider"])


EN_META = json.load(open(os.path.join(EN_DIR, "onnx", "model.json"), encoding="utf-8"))
EN_VOICES = EN_META["voices"]
EN_SESSION = _session(os.path.join(EN_DIR, "onnx", "model.onnx"))
AR_SESSION = _session(os.path.join(AR_DIR, "onnx", "model.onnx"))

import dizione  # noqa: E402
from tiny_voca_ar import arabic_frontend  # noqa: E402
from tiny_voca_ar.numbers import expand_numbers  # noqa: E402
from tiny_voca_ar.text import NothingToPronounce, phonemize as ar_phonemize  # noqa: E402

SENTENCE_END = re.compile(r"(?<=[.!?؟…])\s+(?=\S)")
CLAUSE_END = re.compile(r"(?<=[،,;؛:])\s+")
SCRIPT_RUN = re.compile(r"([\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF0-9\s،؛؟]+|[A-Za-z0-9\s.,!?;:'\"-]+)")
AR_CHAR_RE = re.compile(r"[\u0600-\u06FF]")
EN_CHAR_RE = re.compile(r"[A-Za-z]")
MAX_CHARS = 1500
EN_MAX_TOKENS = 480
AR_MAX_TOKENS = 500


def _one(v: float):
    return np.array([v], dtype=np.float32)


def _run(session, phones, voice: int, speed: float, pitch_shift: float, pitch_range: float):
    audio, _ = session.run(None, {
        "tokens": np.array([phones.ids], dtype=np.int64),
        "stress": np.array([phones.stress], dtype=np.int64),
        "voice": np.array([voice], dtype=np.int64),
        "speed": _one(speed),
        "pitch_shift": _one(pitch_shift * 0.058),
        "pitch_range": _one(pitch_range),
    })
    return audio[0]


def _pieces(text: str):
    parts = [p for p in CLAUSE_END.split(text) if p.strip()]
    if len(parts) > 1:
        return parts
    words = text.split()
    if len(words) < 2:
        return []
    half = len(words) // 2
    return [" ".join(words[:half]), " ".join(words[half:])]


def synth_en(text: str, voice: int, speed: float, pitch: float, prange: float) -> np.ndarray:
    gap = np.zeros(int(0.10 * RATE), dtype=np.float32)
    waves = []

    def read(piece: str):
        piece = piece.strip()
        if not piece:
            return
        phones = dizione.phonemize(piece)
        if len(phones.ids) <= EN_MAX_TOKENS:
            wav = _run(EN_SESSION, phones, voice, speed, pitch, prange)
            peak = float(np.abs(wav).max()) or 1.0
            waves.extend([wav * (0.9 / peak), gap])
            return
        for part in _pieces(piece):
            read(part)

    for sentence in SENTENCE_END.split(text):
        read(sentence)
    return np.concatenate(waves[:-1]) if waves else np.zeros(0, dtype=np.float32)


def synth_ar(text: str, speed: float, pitch: float, prange: float) -> np.ndarray:
    gap = np.zeros(int(0.10 * RATE), dtype=np.float32)
    waves = []

    def read(piece: str):
        try:
            phones = ar_phonemize(piece)
        except NothingToPronounce:
            return
        if len(phones) <= AR_MAX_TOKENS:
            wav = _run(AR_SESSION, phones, 0, speed, pitch, prange)
            peak = float(np.abs(wav).max()) or 1.0
            waves.extend([wav * (0.9 / peak), gap])
            return
        for part in _pieces(piece):
            read(part)

    for sentence in SENTENCE_END.split(expand_numbers(text)):
        read(sentence)
    return np.concatenate(waves[:-1]) if waves else np.zeros(0, dtype=np.float32)


def synth_code_switch(text: str, voice: str | int, speed: float, pitch: float, prange: float) -> np.ndarray:
    """Synthesizes mixed Egyptian Arabic + English seamlessly."""
    if TVN_MODEL is not None and TVN_MODULE is not None:
        v_name = voice if isinstance(voice, str) and voice in ARZCS_VOICES else "arzcs_female"
        audio = TVN_MODULE.speak(TVN_MODEL, text, v_name, speed=speed)
        peak = float(np.abs(audio).max()) or 1.0
        return (audio * (0.9 / peak)).astype(np.float32)

    # Pure-Python code-switching: split into Arabic & English segments seamlessly
    en_idx = voice if isinstance(voice, int) else (EN_VOICES.index(voice) if voice in EN_VOICES else 0)
    short_gap = np.zeros(int(0.05 * RATE), dtype=np.float32)
    # Normalize "الـ meeting" -> "ال" + "meeting" so Arabic prefix & English word flow cleanly
    normalized = re.sub(r"الـ\s*", "ال ", text)
    segments = [m.group(0).strip() for m in SCRIPT_RUN.finditer(normalized) if m.group(0).strip()]
    waves = []
    for seg in segments:
        has_ar = bool(AR_CHAR_RE.search(seg))
        has_en = bool(EN_CHAR_RE.search(seg))
        if has_ar:
            wav = synth_ar(seg, speed, pitch, prange)
        elif has_en:
            wav = synth_en(seg, en_idx, speed, pitch, prange)
        else:
            continue
        if wav.size > 0:
            waves.extend([wav, short_gap])
    return np.concatenate(waves[:-1]) if waves else np.zeros(0, dtype=np.float32)


def to_wav(audio: np.ndarray) -> bytes:
    pcm = (np.clip(audio, -1, 1) * 32767).astype(np.int16)
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(pcm.tobytes())
    return buf.getvalue()


class SpeakReq(BaseModel):
    text: str
    lang: str = "auto"
    voice: str | int = "arzcs_female"
    speed: float = 1.0
    pitch: float = 0.0
    pitch_range: float = 1.0


app = FastAPI(title="OutboxAgents (Dabot) TTS")


@app.on_event("startup")
def warm():
    try:
        arabic_frontend.diacritize(["مرحبا"])
    except Exception as exc:  # noqa: BLE001
        print(f"[tts] Arabic diacritizer warm-up note: {exc}", flush=True)


@app.get("/health")
def health():
    return {
        "ok": True,
        "sampleRate": RATE,
        "primaryModel": "oddadmix/tiny-voca-neural-egyptian-code-switching",
        "neuralActive": TVN_MODEL is not None,
        "note": TVN_ERROR or "neural code-switching active",
        "languages": ["ar", "en", "arz-en"],
    }


@app.get("/voices")
def voices():
    return {
        "arz-en": {
            "model": "oddadmix/tiny-voca-neural-egyptian-code-switching",
            "voices": ARZCS_VOICES,
            "neuralActive": TVN_MODEL is not None,
        },
        "en": {"model": "oddadmix/tiny-voca-english", "voices": EN_VOICES},
        "ar": {"model": "oddadmix/tiny-voca-arabic", "voices": ["a000"]},
    }


@app.post("/speak")
def speak(req: SpeakReq):
    text = (req.text or "").strip()[:MAX_CHARS]
    if not text:
        raise HTTPException(400, "empty text")
    if text[-1] not in ".!?؟…":
        text += "."
    speed = min(max(req.speed, 0.6), 1.6)
    pitch = min(max(req.pitch, -6.0), 6.0)
    prange = min(max(req.pitch_range, 0.2), 2.0)
    try:
        with LOCK:
            has_ar = bool(AR_CHAR_RE.search(text))
            has_en = bool(EN_CHAR_RE.search(text))
            if (has_ar and has_en) or req.lang == "auto" or req.voice in ARZCS_VOICES:
                audio = synth_code_switch(text, req.voice, speed, pitch, prange)
            elif req.lang == "ar" or has_ar:
                audio = synth_ar(text, speed, pitch, prange)
            else:
                v = req.voice
                idx = v if isinstance(v, int) else (EN_VOICES.index(v) if v in EN_VOICES else 0)
                audio = synth_en(text, idx, speed, pitch, prange)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(500, f"synthesis failed: {exc}") from exc
    if audio.size == 0:
        raise HTTPException(422, "nothing to pronounce")
    return Response(to_wav(audio), media_type="audio/wav",
                    headers={"X-Duration": f"{audio.size / RATE:.3f}"})


if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=int(os.environ.get("DABOT_TTS_PORT", "43111")), log_level="warning")
