"""clean_words est le garde-fou anti-hallucination de jp_vocab_sync.

Le modèle peut produire un mot japonais parfaitement plausible qui n'est pas
dans le titre. C'est invérifiable à l'œil et ça pollue durablement la base,
donc la règle est mécanique : tout mot absent du titre natif est jeté.

Run: python tests/test_jp_vocab.py
"""
import sys

# La console Windows est en cp1252 : sans ca, un caractere hors Latin-1 dans un
# libelle de check fait planter le test au print, alors qu'il est en train de reussir.
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "pipelines"))

# jp_vocab_sync importe google.genai au chargement ; on ne veut pas de cette
# dépendance pour tester de la logique pure. On neutralise l'import.
import types  # noqa: E402
if "google" not in sys.modules:
    google = types.ModuleType("google")
    genai = types.ModuleType("google.genai")
    genai.Client = object
    google.genai = genai
    sys.modules["google"] = google
    sys.modules["google.genai"] = genai

from jp_vocab_sync import (clean_words, safe_json_parse, check_word, kana_to_romaji,  # noqa: E402
                           to_hiragana, has_learnable_chars, should_attempt)
from datetime import datetime, timedelta, timezone  # noqa: E402

failures = 0


def check(name, got, expected):
    global failures
    if got != expected:
        failures += 1
        print(f"FAIL {name}\n  expected: {expected!r}\n  got:      {got!r}")
    else:
        print(f"ok   {name}")


NATIVE = "無職転生 ～異世界行ったら本気だす～"


def w(word, meaning="sens", reading="よみ", romaji="yomi"):
    return {"word": word, "reading": reading, "romaji": romaji, "meaning_fr": meaning}


# ── Le garde-fou central ────────────────────────────────────────
check("mot présent dans le titre → gardé",
      [x["word"] for x in clean_words([w("転生")], NATIVE)],
      ["転生"])

check("mot absent du titre → jeté (hallucination)",
      clean_words([w("勇者")], NATIVE),
      [])

check("tri le bon grain de l'ivraie dans un même lot",
      [x["word"] for x in clean_words([w("異世界"), w("魔法"), w("本気")], NATIVE)],
      ["異世界", "本気"])

# ── Robustesse d'entrée ─────────────────────────────────────────
check("entrée non-liste → vide", clean_words({"word": "転生"}, NATIVE), [])
check("entrée None → vide", clean_words(None, NATIVE), [])
check("élément non-dict ignoré", clean_words(["転生", w("転生")], NATIVE)[0]["word"], "転生")
check("mot vide → jeté", clean_words([w("")], NATIVE), [])
check("sens vide → jeté", clean_words([w("転生", meaning="")], NATIVE), [])
check("doublon → dédupliqué", len(clean_words([w("転生"), w("転生")], NATIVE)), 1)

check("plafonné à 5 mots",
      len(clean_words([w(c) for c in "無職転生異世界行本気"], NATIVE)),
      5)

check("sort_order séquentiel",
      [x["sort_order"] for x in clean_words([w("転生"), w("異世界"), w("本気")], NATIVE)],
      [0, 1, 2])

# Depuis le 2026-11-24 : une carte à retourner sans lecture n'apprend rien, et
# « lecture en hiragana uniquement » exclut une lecture absente. Le mot sort.
check("reading vide → mot rejeté (plus de carte sans lecture)",
      clean_words([w("転生", reading="")], NATIVE),
      [])

# ── Contrôles mécaniques (jumeaux de mediatheque-view.js::jpCheckWord) ──
# Cas réels de la base au 2026-11-24 : ランナー lu « らんー », emprunts en
# katakana gardés malgré la consigne, romaji incohérent avec la lecture.
check("emprunt tout en katakana → rejeté",
      clean_words([w("ランナー", reading="らんー")], "サイバーパンク ランナー"), [])
check("mot tout en kana → la lecture EST le mot en hiragana",
      [(x["word"], x["reading"]) for x in clean_words([w("ひとりごと", reading="ひとりこと")], "薬屋のひとりごと")],
      [("ひとりごと", "ひとりごと")])
check("lecture en katakana convertie en hiragana",
      clean_words([w("転生", reading="テンセイ")], NATIVE)[0]["reading"], "てんせい")
check("lecture en romaji → rejeté",
      clean_words([w("転生", reading="tensei")], NATIVE), [])
check("romaji DÉRIVÉ de la lecture, celui du modèle ignoré",
      clean_words([w("転生", reading="てんせい", romaji="kari")], NATIVE)[0]["romaji"], "tensei")
stats = {}
clean_words([w("ランナー"), w("勇者"), w("転生", reading="x")], "ランナー転生", stats=stats)
check("les rejets sont comptés par raison (pour le journal, sans les mots)",
      stats, {"emprunt en katakana": 1, "absent du titre": 1, "lecture hors hiragana": 1})

check("check_word: caracteres latins => rejete", check_word("Re:ゼロ", "ぜろ")[1], "caractères non japonais")
check("check_word: mot valide normalise", check_word(" 異世界 ", "いせかい")[0], ("異世界", "いせかい"))
check("to_hiragana: katakana converti, ー conserve", to_hiragana("ランナー"), "らんなー")

# ── Romaji (Hepburn simplifié) ──────────────────────────────────
for kana, roma in [("てんせい", "tensei"), ("いせかい", "isekai"), ("らんなー", "rannaa"),
                   ("きゃら", "kyara"), ("ちょっと", "chotto"), ("まっちゃ", "matcha"),
                   ("しんいち", "shin'ichi"), ("ほんき", "honki"), ("じゅじゅつ", "jujutsu"),
                   ("ふぁいなる", "fainaru"), ("がっこう", "gakkou")]:
    check(f"kana_to_romaji: {kana}", kana_to_romaji(kana), roma)
check("kana_to_romaji: caractere inconnu => None plutot qu'un faux", kana_to_romaji("転生"), None)
check("kana_to_romaji: vide => None", kana_to_romaji(""), None)

# ── Plus d'appel Gemini quotidien pour rien ─────────────────────
check("has_learnable_chars: titre tout en katakana + latin => non",
      has_learnable_chars("サイバーパンク エッジランナーズ"), False)
check("has_learnable_chars: titre avec kanji => oui", has_learnable_chars(NATIVE), True)
check("has_learnable_chars: titre avec hiragana => oui", has_learnable_chars("よふかしのうた"), True)

NOW = datetime(2026, 11, 24, 8, 0, tzinfo=timezone.utc)   # un mardi (weekday 1)
fresh = {"id": "00000001-aaaa", "added_at": (NOW - timedelta(hours=20)).isoformat()}
check("should_attempt: franchise ajoutee hier => tentee", should_attempt(fresh, NOW), True)
# Identifiants choisis pour tomber le mardi (0x08 % 7 = 1) et un autre jour (0x09 % 7 = 2).
old_tue = {"id": "00000008-aaaa", "added_at": "2026-08-01T00:00:00+00:00"}
old_wed = {"id": "00000009-aaaa", "added_at": "2026-08-01T00:00:00+00:00"}
check("should_attempt: ancienne sans mot, son jour de la semaine => tentee", should_attempt(old_tue, NOW), True)
check("should_attempt: ancienne sans mot, un autre jour => pas d'appel", should_attempt(old_wed, NOW), False)
check("should_attempt: --force passe outre", should_attempt(old_wed, NOW, force=True), True)
check("should_attempt: date d'ajout illisible => tentee (prudence)",
      should_attempt({"id": "00000009-aaaa", "added_at": None}, NOW), True)
# Sur une semaine, une franchise ancienne n'est tentee qu'une fois.
check("should_attempt: une seule tentative sur sept jours",
      sum(should_attempt(old_wed, NOW + timedelta(days=d)) for d in range(7)), 1)

# ── Parsing de la réponse modèle ────────────────────────────────
check("JSON nu", safe_json_parse('[{"word":"転生"}]'), [{"word": "転生"}])
check("JSON en bloc ```json", safe_json_parse('```json\n[{"word":"転生"}]\n```'), [{"word": "転生"}])
check("JSON en bloc ``` nu", safe_json_parse('```\n[]\n```'), [])
check("JSON invalide → None", safe_json_parse("désolé, je ne peux pas"), None)
check("vide → None", safe_json_parse(""), None)

# ── Le passage : un appel par franchise, chacun noté en base ────
import contextlib  # noqa: E402
import io  # noqa: E402
import os  # noqa: E402

import jp_vocab_sync  # noqa: E402
import media_tracker_common  # noqa: E402

FRANCHISES = [{"id": f"0000000{i}-x", "title_native": NATIVE, "media_type": "anime", "added_at": None} for i in (1, 2)]
answers, logged, written = ['[{"word":"転生","reading":"てんせい","meaning_fr":"réincarnation"}]', None], [], []


class FakeModels:
    def generate_content(self, model=None, contents=None):
        answer = answers.pop(0)
        if answer is None:
            raise RuntimeError("503 UNAVAILABLE")
        return types.SimpleNamespace(text=answer, usage_metadata=None)


def fake_post(url, json=None, **kw):
    logged.append((url.rsplit("/", 1)[1], json["pipeline"], json["status"]))
    return types.SimpleNamespace(raise_for_status=lambda: None)


media_tracker_common.requests.post = fake_post
jp_vocab_sync.THROTTLE_S = 0
jp_vocab_sync.sb_env = lambda: ("https://fake.supabase.co", {})
jp_vocab_sync.sb_get = lambda url, headers, table, qs: FRANCHISES if table == "media_franchises" else []
jp_vocab_sync.sb_upsert = lambda url, headers, table, rows, key: written.append((table, [r["word"] for r in rows]))
jp_vocab_sync._genai_client = lambda key: types.SimpleNamespace(models=FakeModels())
os.environ["GEMINI_API_KEY"] = "fake-key"
sys.argv = ["jp_vocab_sync.py"]
with contextlib.redirect_stdout(io.StringIO()):
    code = jp_vocab_sync.main()
check("passage : un appel raté n'arrête pas le suivant, les mots trouvés sont écrits", (code, written), (0, [("jp_words", ["転生"])]))
check("passage : les deux appels à Gemini sont notés",
      logged, [("gemini_api_calls", "jp_vocab_sync.py", "ok"), ("gemini_api_calls", "jp_vocab_sync.py", "error")])

print()
if failures:
    print(f"{failures} test(s) en échec")
    sys.exit(1)
print("tous les tests passent")
