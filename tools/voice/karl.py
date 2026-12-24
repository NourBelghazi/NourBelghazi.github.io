"""Voix de Karl -> assets/voice/karl-<n>.mp3. Tout tourne en local (Kokoro-82M, licence Apache 2.0).
    pip install kokoro-onnx soundfile scipy numpy praat-parselmouth "protobuf>=5" ; ffmpeg dans le PATH
    kokoro-v1.0.onnx et voices-v1.0.bin (github.com/thewh1teagle/kokoro-onnx, release model-files-v1.0) à côté de ce fichier
L'accent est écrit en phonétique : « git », « meanin' », « jer » ; la voix est ensuite descendue de 2,6 demi-tons.
    python karl.py [numéros]   (sans numéro : toutes les répliques)"""
import subprocess, sys
from pathlib import Path
import numpy as np, parselmouth, soundfile as sf
from parselmouth.praat import call
from scipy.signal import butter, fftconvolve, sosfilt
from kokoro_onnx import Kokoro

HERE = Path(__file__).parent; OUT = HERE.parents[1] / 'assets' / 'voice'; SR = 44100
# Une réplique = morceaux (phonèmes, vitesse, silence après)
LINES = [
    [("ɡˌɪt ˈWɾə hˈɪɹ, jə lˈɪɾəl ɹˈæskəl!", .95, 0)],
    [("ˈɑ, jʊɹ fˈInəli əwˈAk, lˈɪɾəl mˈæn.", .82, 0)],
    [("bˌɪn mˈinɪn tə θˈæŋk jə fɔɹ ðæt ˈæp əv jˈɔɹz.", .85, 0)],
    'hesitation', # voir hesitation()
    [("ˈɑ, hˈɛl. kɹˈɑp ʃˈɪft, ɔɹ wʌtˈɛvɚ jə kˈɔl ɪt.", .85, 0)],
    'award', # voir liaison()
    [("nˈW, ðˌA mˈIɾəv lˈId əbˌWt ðə mˈun lˈændɪŋ...", .82, 0)],
    [("bˌʌt ðˌA ʃˈʊɹ əz hˈɛl ɡˌɑt ðˈɪs wˌʌn ɹˈIt.", .8, 0)],
]
CHAIN = ('aresample=44100,atempo=1.09,highpass=f=45,equalizer=f=115:t=q:w=1:g=4,equalizer=f=350:t=q:w=1.2:g=-2,'
         'equalizer=f=2800:t=q:w=1:g=3,acompressor=threshold=-20dB:ratio=3.5:attack=6:release=120:makeup=2')

def trim(x, sr):
    loud = np.flatnonzero(np.convolve(np.abs(x), np.ones(240) / 240, 'same') > .006)
    return x[max(0, loud[0] - int(.03 * sr)):loud[-1] + int(.12 * sr)]

def tune(x, sr, notes, stretch=(), gain=()): # change la mélodie (s, Hz), la durée (s, facteur) et le volume (s, facteur) sans toucher au timbre
    if gain: x = x * np.interp(np.arange(len(x)) / sr, *zip(*gain))
    m = call(parselmouth.Sound(x, sr), 'To Manipulation', .01, 55, 220); pitch, length = call(m, 'Extract pitch tier'), call(m, 'Extract duration tier')
    if notes: call(pitch, 'Remove points between', notes[0][0], notes[-1][0])
    for t, hz in notes: call(pitch, 'Add point', t, hz)
    for t, k in stretch: call(length, 'Add point', t, k)
    call([pitch, m], 'Replace pitch tier'); call([length, m], 'Replace duration tier')
    return call(m, 'Get resynthesis (overlap-add)').values[0]

def liaison(): # « nominee award » d'un seul souffle : ni chute de ton, ni creux, ni voyelle qui traîne entre les deux mots
    x, sr = kokoro.create("hˈɜd jə ɡˌɑt jɚsˈɛlf ə ɡlˈObəl nˌɑmənɪ əwˈɔɹd fɹʌm ðæt nˈæsə spˈAs ˈæps θˈɪŋ.", voice=voice, speed=.92, lang='en-us', is_phonemes=True)
    return trim(tune(x, sr, [(1.69, 90), (1.85, 89), (2.1, 88), (2.25, 86), (2.38, 82)], [(1.76, 1), (1.77, .6), (2.06, .6), (2.07, 1)],
                     [(1.7, 1), (1.85, 1.3), (2.02, 1.7), (2.12, 1.2), (2.2, 1)]), sr), sr

def speed_model(path):
    """Accepte un débit par phonème dans Kokoro v1.0, sans modifier le fichier ONNX."""
    from google.protobuf import descriptor_pb2, descriptor_pool, message_factory

    # Sous-ensemble du format ONNX. Protobuf préserve les autres champs (dont les poids).
    # Permet de garder les dépendances locales sans installer le paquet onnx.
    schema = descriptor_pb2.FileDescriptorProto(name='karl.proto')
    def message(type_name, **fields):
        msg = schema.message_type.add(name=type_name)
        for key, (number, kind) in fields.items():
            f = msg.field.add(name=key, number=number, label=3 if kind.startswith('*') else 1)
            kind = kind.lstrip('*')
            f.type = {'int': 3, 'str': 9}.get(kind, 11)
            if f.type == 11:
                f.type_name = kind

    message('Dim', param=(2, 'str'))
    message('Shape', dim=(1, '*Dim'))
    message('Tensor', elem_type=(1, 'int'), shape=(2, 'Shape'))
    message('Type', tensor=(1, 'Tensor'))
    message('Input', name=(1, 'str'), type=(2, 'Type'))
    message('Graph', input=(11, '*Input'))
    message('Model', graph=(7, 'Graph'))
    pool = descriptor_pool.DescriptorPool()
    pool.Add(schema)
    Model = message_factory.GetMessageClass(pool.FindMessageTypeByName('Model'))
    model = Model.FromString(path.read_bytes())
    graph = model.graph
    # Le débit varie par phonème dans le prédicteur de durées, avant la synthèse.
    speed_input, = (item for item in graph.input if item.name == 'speed')
    dim = speed_input.type.tensor.shape.dim[0]
    dim.Clear()
    dim.param = 'sequence_length'
    return model.SerializeToString()

def hesitation():
    # Kokoro v1.0, am_onyx. Le timbre reste inchangé (128 premières valeurs).
    # Ces écarts de prosodie sont ajustés pour la phrase entière, en dix-millièmes.
    style = voice[120].copy()
    style[..., 128:] += np.array([
        384, 273, -404, -926, 366, 477, 354, -538, 378, -1110, 1099, -107, -713, 262, -579, -493,
        -93, 66, -231, -680, -465, -608, -727, -349, -733, 373, -144, 396, 289, 729, -223, -270,
        530, 255, 253, -175, -557, 277, -530, 165, 814, -1670, -492, -100, 656, 299, 589, 362,
        171, -532, 266, -146, 283, 663, 306, -178, -96, 140, -48, -470, 393, -112, 584, 334,
        -788, -152, 762, 157, 248, 103, 211, 568, -977, 590, 77, 509, 840, -184, -635, 316,
        739, -31, -831, -854, 1506, 61, 1201, 103, 86, 801, 467, 150, -1086, -702, -358, -283,
        -195, 446, 297, -151, -1123, -474, 395, -805, 391, -138, -441, 756, -743, -641, -73, -496,
        216, -1318, 530, -12, 740, 153, -512, 191, 400, -70, 471, 877, -35, 1045, 107, 966,
    ], dtype=np.float32) / 10000

    # « Field… Swap? No, Field… Change? » en une prise avec son contexte.
    import onnxruntime as ort
    text = 'bˌɪn mˈinɪn tə θˈæŋk jə fɔɹ ðæt ˈæp əv jˈɔɹz. fˈild swˈɑp? nˈO, fˈildʧˈAnʤ? ˈɑ, hˈɛl. kɹˈɑp ʃˈɪft, ɔɹ wʌtˈɛvɚ jə kˈɔl ɪt.'
    tokens = kokoro.tokenizer.tokenize(text)
    if len(tokens) != len(text):
        raise ValueError("Vérifier la correspondance entre les phonèmes et les jetons de Kokoro.")
    # Débits pour les jetons à partir du premier /f/, avant la synthèse.
    rates = [
        1, 0.78, 0.65, 0.83, 1.12, 1.2, 1.1, 1, 1.11, 0.77, 0.93, 0.54,
        0.78, 0.93, 0.76, 0.8, 0.65, 0.71, 0.77, 0.9, 0.83, 0.8, 0.75, 0.87,
    ]
    speed = np.full(len(tokens) + 2, 1.03, dtype=np.float32)
    pos = text.index('fˈild') + 1  # jeton initial
    speed[pos:pos + len(rates)] = rates
    options = ort.SessionOptions()
    options.intra_op_num_threads = 3
    session = ort.InferenceSession(speed_model(HERE / 'kokoro-v1.0.onnx'), options,
                                   providers=['CPUExecutionProvider'])
    x = session.run(None, dict(tokens=np.array([[0, *tokens, 0]], dtype=np.int64),
                               style=style, speed=speed))[0].ravel()
    sr = 24000
    # Le premier nom est prononcé en une prise. Reprise de S1 dans le creux avant No.
    x = x[54300:73200].copy()
    style = voice[120].copy()
    style[..., 128:] += np.array([
        325, 231, -342, -785, 310, 404, 300, -456, 320, -941, 931, -91, -604, 222, -491, -418,
        -79, 56, -196, -576, -394, -515, -616, -296, -621, 316, -122, 336, 245, 618, -189, -229,
        449, 216, 214, -148, -472, 235, -449, 140, 690, -1415, -417, -85, 556, 253, 499, 307,
        145, -451, 225, -124, 240, 562, 259, -151, -81, 119, -41, -398, 333, -95, 495, 283,
        -668, -129, 646, 133, 210, 87, 179, 481, -828, 500, 65, 431, 712, -156, -538, 268,
        626, -26, -704, -724, 1276, 52, 1018, 87, 73, 679, 396, 127, -920, -595, -303, -240,
        -165, 378, 252, -128, -952, -402, 335, -682, 331, -117, -374, 641, -630, -543, -62, -420,
        183, -1117, 449, -10, 627, 130, -434, 162, 339, -59, 399, 743, -30, 886, 91, 819,
    ], dtype=np.float32) / 10000

    # « Field… Swap? No, Field… Change? » en une prise avec son contexte.
    import onnxruntime as ort
    text = 'bˌɪn mˈinɪn tə θˈæŋk jə fɔɹ ðæt ˈæp əv jˈɔɹz. fˈild swɑp? nˈO, fˈildʧˈAnʤ? ˈɑ, hˈɛl. kɹˈɑp ʃˈɪft, ɔɹ wʌtˈɛvɚ jə kˈɔl ɪt.'
    tokens = kokoro.tokenizer.tokenize(text)
    if len(tokens) != len(text):
        raise ValueError("Vérifier la correspondance entre les phonèmes et les jetons de Kokoro.")
    # Débits pour les jetons à partir du premier /f/, avant la synthèse.
    rates = [
        1.03, 0.8, 0.66, 0.88, 1.32, 1.6, 1.22, 0.94, 0.69, 0.93, 0.54, 0.78,
        0.93, 0.76, 0.8, 0.65, 0.71, 0.77, 0.9, 0.83, 0.8, 0.75, 0.87,
    ]
    speed = np.full(len(tokens) + 2, 1.03, dtype=np.float32)
    pos = text.index('fˈild') + 1  # jeton initial
    speed[pos:pos + len(rates)] = rates
    tail = session.run(None, dict(tokens=np.array([[0, *tokens, 0]], dtype=np.int64),
                               style=style, speed=speed))[0].ravel()
    tail = tail[56100:100800]
    fade = np.linspace(0, 1, 600)
    x[-600:] = x[-600:] * (1 - fade) + tail[16200:16800] * fade
    x = np.r_[x, tail[16800:]]
    x[:240] *= np.linspace(0, 1, 240)
    x[-600:] *= np.linspace(1, 0, 600)
    return x, sr

kokoro = Kokoro(str(HERE / 'kokoro-v1.0.onnx'), str(HERE / 'voices-v1.0.bin')); voice = kokoro.get_voice_style('am_onyx')
room = np.random.default_rng(4).standard_normal(int(.32 * SR)) * np.exp(-np.arange(int(.32 * SR)) / SR / .07)
room = sosfilt(butter(2, 2600, 'low', fs=SR, output='sos'), room); room /= np.sqrt((room ** 2).sum())
OUT.mkdir(exist_ok=True)
only = {int(a) for a in sys.argv[1:]}
for n, parts in enumerate(LINES, 1):
    if only and n not in only: continue
    pieces = []
    if isinstance(parts, str): x, sr = {'hesitation': hesitation, 'award': liaison}[parts](); pieces, parts = [x], []
    for text, speed, gap in parts:
        x, sr = kokoro.create(text, voice=voice, speed=speed, lang='en-us', is_phonemes=True); pieces += [trim(x, sr), np.zeros(int(gap * sr))]
    raw, low = HERE / 'raw.wav', HERE / 'low.wav'; sf.write(raw, np.concatenate(pieces), sr)
    # La réplique 4 a déjà son débit définitif à la sortie de Kokoro.
    fx = CHAIN.replace('atempo=1.09,', '') if n == 4 else CHAIN
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', raw, '-af', f'asetrate={int(sr * 2 ** (-2.6 / 12))},{fx}', low], check=True)
    y = np.concatenate([sf.read(low)[0], np.zeros(int(.25 * SR))]); y = y + fftconvolve(y, room)[:len(y)] * .13
    y *= .12 / np.sqrt((y[np.abs(y) > .01] ** 2).mean()); sf.write(low, np.tanh(y * 1.1) / 1.1, SR)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', low, '-ac', '1', '-b:a', '72k', OUT / f'karl-{n}.mp3'], check=True)
    raw.unlink(); low.unlink()
