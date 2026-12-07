# Dabot voice engine (local TTS)

Two ONNX models, CPU only, started automatically by the Dabot server (set `DABOT_TTS_AUTOSTART=0` to disable,
`DABOT_PYTHON` to choose the interpreter, `DABOT_TTS_PORT` to change port 43111).

| Model | Folder | Voices |
|---|---|---|
| oddadmix/tiny-voca-english | `models/tiny-voca-english` | 8 (a000 am6 nf2 nm2 sf1 sm3 pf4 pm2), American English |
| oddadmix/tiny-voca-arabic | `models/tiny-voca-arabic` (+ `tiny-voca-arabic-frontend`) | 1, Modern Standard Arabic |

The Arabic model needs the CATT diacritizer (`models/tiny-voca-arabic-frontend/catt_tashkeel/onnx_models`, ~89 MB, from github.com/abjadai/catt).

Install deps: `pip install -r tts/requirements.txt`
