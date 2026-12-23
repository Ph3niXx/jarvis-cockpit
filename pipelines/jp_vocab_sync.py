#!/usr/bin/env python3
"""
Vocabulaire japonais des franchises de la Médiathèque → Supabase.

Extrait, pour chaque franchise anime, les mots japonais utiles de son titre
natif, avec lecture en hiragana, romaji et sens en français. Le front s'en
sert pour la bande « Avant l'épisode » : des cartes à retourner (le mot seul,
puis la lecture et le sens), en répétition espacée sans dette.

Pourquoi Gemini plutôt qu'une chaîne NLP (sudachipy + JMdict) :
  - JMdict glose en anglais ; l'utilisateur veut du français
  - la segmentation seule ne dit pas quels mots valent la peine d'être appris
  - Gemini Flash-Lite est déjà dans la stack, gratuit, et une franchise coûte
    un appel une seule fois : le coût marginal est nul

CONTRÔLES MÉCANIQUES (le modèle se trompe, la base l'a montré : ランナー lu
« らんー », emprunts en katakana gardés malgré la consigne) :
  - le mot doit figurer dans le titre natif (garde-fou anti-hallucination) ;
  - que des caractères japonais, et pas un mot tout en katakana ;
  - un mot tout en kana se lit comme il s'écrit : sa lecture est le mot en
    hiragana, quoi qu'en dise le modèle ;
  - sinon la lecture doit être en hiragana ;
  - le romaji est DÉRIVÉ de la lecture (table Hepburn), jamais demandé au
    modèle : les deux ne peuvent plus diverger.
Jumeau front : cockpit/lib/mediatheque-view.js::jpCheckWord (mêmes règles).

INCRÉMENTAL : une franchise qui a des mots n'est jamais retraitée. Une
franchise SANS mot retenu ne coûte plus un appel par jour : un titre sans
kanji ni hiragana est écarté sans appel (il ne peut rien donner), une
franchise ajoutée depuis plus de deux jours n'est retentée qu'une fois par
semaine (jour tiré de son identifiant). Aucune migration : rien à mémoriser.

CONFIDENTIALITÉ : les journaux d'Actions d'un dépôt public sont lisibles par
tous. Sans --verbose, on n'imprime que des identifiants opaques et des
compteurs, ni titre ni mot.

Usage:
    python pipelines/jp_vocab_sync.py
    python pipelines/jp_vocab_sync.py --dry-run     # n'enregistre aucun mot
    python pipelines/jp_vocab_sync.py --force       # retraite tout
    python pipelines/jp_vocab_sync.py --limit 5     # borne le nombre d'appels
    python pipelines/jp_vocab_sync.py --recheck     # applique les contrôles aux mots en base, sans Gemini
    python pipelines/jp_vocab_sync.py --verbose     # titres et mots dans le journal (local)
"""

import json
import os
import re
import sys
import time
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from media_tracker_common import ask_gemini, sb_env, sb_get, sb_upsert, sb_delete, short_id  # noqa: E402

MODEL = "gemini-2.5-flash-lite"
MAX_WORDS_PER_TITLE = 5
THROTTLE_S = 1.0
NEW_FRANCHISE_DAYS = 2      # une franchise plus récente est traitée chaque jour

# Un titre sans un seul caractère japonais (kanji ou kana) n'a rien à donner.
JP_CHARS = re.compile(r"[぀-ゟ゠-ヿ一-鿿]")
# Un titre sans kanji NI hiragana (que du katakana et du latin) ne peut donner
# aucun mot retenu : les mots tout en katakana sont rejetés. Pas d'appel.
LEARNABLE_CHARS = re.compile(r"[ぁ-ゖ一-鿿㐀-䶿々]")

# Mêmes plages que mediatheque-view.js (hiragana 3041-3096 + ゝゞ, katakana
# 30A1-30FA + ー ヽ ヾ, kanji 4E00-9FFF et 3400-4DBF, 々 〆).
KANA_ONLY = re.compile(r"^[぀-ゟ゠-ヿ]+$")
KATA_ONLY = re.compile(r"^[゠-ヿ]+$")
JP_WORD = re.compile(r"^[ぁ-ゖゝゞァ-ヺー-ヾ"
                     r"々〆一-鿿㐀-䶿]+$")
HIRA_READING = re.compile(r"^[ぁ-ゖゝゞー]+$")

PROMPT = """Tu es professeur de japonais pour un francophone qui regarde beaucoup d'anime.

Voici le titre original d'une série qu'il suit :
  Titre japonais : {native}
  Romanisation   : {romaji}
  Genres         : {genres}

Extrais au maximum {max_words} mots ou expressions japonais VRAIMENT PRÉSENTS dans ce titre,
en privilégiant ceux qui reviennent souvent dans ce genre et qui valent la peine d'être retenus.

Règles strictes :
- N'invente RIEN. Chaque mot doit apparaître littéralement dans le titre japonais.
- Ignore les particules seules (の, は, が, を, に, で…) et la ponctuation décorative (～, 【】).
- Ignore les emprunts à l'anglais transcrits en katakana (ライフ, スキル, チート…) :
  ils n'apprennent rien à un francophone.
- Découpe en mots utiles, pas en kanji isolés : « 異世界 » vaut mieux que « 異 » puis « 世界 ».
- La lecture doit être en hiragana uniquement.
- Le sens doit être court (1 à 4 mots français), sans article ni phrase.
- S'il n'y a aucun mot digne d'intérêt, renvoie un tableau vide.

Réponds UNIQUEMENT par un tableau JSON, sans texte autour, sans backticks :
[{{"word":"転生","reading":"てんせい","meaning_fr":"réincarnation"}}]
"""


def safe_json_parse(text):
    """Parse le JSON d'une réponse Gemini en tolérant les backticks."""
    if not text:
        return None
    cleaned = re.sub(r"^```(?:json)?\s*", "", text.strip())
    cleaned = re.sub(r"\s*```$", "", cleaned)
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        return None


# ── Kana ────────────────────────────────────────────────────────
def to_hiragana(s):
    """Katakana → hiragana (ァ-ヶ, ヽ ヾ) ; le reste inchangé, ー compris."""
    return "".join(chr(ord(c) - 0x60) if ("ァ" <= c <= "ヶ" or c in "ヽヾ") else c
                   for c in (s or ""))


_KANA = {
    "あ": "a", "い": "i", "う": "u", "え": "e", "お": "o",
    "か": "ka", "き": "ki", "く": "ku", "け": "ke", "こ": "ko",
    "さ": "sa", "し": "shi", "す": "su", "せ": "se", "そ": "so",
    "た": "ta", "ち": "chi", "つ": "tsu", "て": "te", "と": "to",
    "な": "na", "に": "ni", "ぬ": "nu", "ね": "ne", "の": "no",
    "は": "ha", "ひ": "hi", "ふ": "fu", "へ": "he", "ほ": "ho",
    "ま": "ma", "み": "mi", "む": "mu", "め": "me", "も": "mo",
    "や": "ya", "ゆ": "yu", "よ": "yo",
    "ら": "ra", "り": "ri", "る": "ru", "れ": "re", "ろ": "ro",
    "わ": "wa", "ゐ": "i", "ゑ": "e", "を": "o", "ん": "n",
    "が": "ga", "ぎ": "gi", "ぐ": "gu", "げ": "ge", "ご": "go",
    "ざ": "za", "じ": "ji", "ず": "zu", "ぜ": "ze", "ぞ": "zo",
    "だ": "da", "ぢ": "ji", "づ": "zu", "で": "de", "ど": "do",
    "ば": "ba", "び": "bi", "ぶ": "bu", "べ": "be", "ぼ": "bo",
    "ぱ": "pa", "ぴ": "pi", "ぷ": "pu", "ぺ": "pe", "ぽ": "po",
    "ゔ": "vu",
    "ぁ": "a", "ぃ": "i", "ぅ": "u", "ぇ": "e", "ぉ": "o",
    "ゃ": "ya", "ゅ": "yu", "ょ": "yo", "ゎ": "wa", "ゕ": "ka", "ゖ": "ke",
}
_DIGRAPHS = {
    "きゃ": "kya", "きゅ": "kyu", "きょ": "kyo", "しゃ": "sha", "しゅ": "shu", "しょ": "sho",
    "ちゃ": "cha", "ちゅ": "chu", "ちょ": "cho", "にゃ": "nya", "にゅ": "nyu", "にょ": "nyo",
    "ひゃ": "hya", "ひゅ": "hyu", "ひょ": "hyo", "みゃ": "mya", "みゅ": "myu", "みょ": "myo",
    "りゃ": "rya", "りゅ": "ryu", "りょ": "ryo", "ぎゃ": "gya", "ぎゅ": "gyu", "ぎょ": "gyo",
    "じゃ": "ja", "じゅ": "ju", "じょ": "jo", "ぢゃ": "ja", "ぢゅ": "ju", "ぢょ": "jo",
    "びゃ": "bya", "びゅ": "byu", "びょ": "byo", "ぴゃ": "pya", "ぴゅ": "pyu", "ぴょ": "pyo",
    "しぇ": "she", "じぇ": "je", "ちぇ": "che", "いぇ": "ye",
    "ふぁ": "fa", "ふぃ": "fi", "ふぇ": "fe", "ふぉ": "fo",
    "てぃ": "ti", "でぃ": "di", "とぅ": "tu", "どぅ": "du",
    "うぃ": "wi", "うぇ": "we", "うぉ": "wo",
    "ゔぁ": "va", "ゔぃ": "vi", "ゔぇ": "ve", "ゔぉ": "vo",
    "つぁ": "tsa", "つぃ": "tsi", "つぇ": "tse", "つぉ": "tso",
}


def kana_to_romaji(reading):
    """Hepburn simplifié depuis une lecture en kana. None sur un caractère inconnu.

    っ double la consonne suivante (っち → tchi), ん devant voyelle ou y devient
    « n' » (しんいち → shin'ichi), ー répète la voyelle précédente (らんなー →
    rannaa). Un romaji faux est pire qu'un romaji absent : sur un caractère que
    la table ne connaît pas, on rend None.
    """
    s = to_hiragana(reading)
    if not s:
        return None
    out, i, double, prev_n = [], 0, False, False
    while i < len(s):
        ch = s[i]
        if ch == "っ":
            double = True
            i += 1
            continue
        if ch == "ー":
            last = out[-1] if out else ""
            vowel = next((c for c in reversed(last) if c in "aeiou"), "")
            out.append(vowel)
            i += 1
            prev_n = False
            continue
        if ch in "ゝゞ":
            out.append(out[-1] if out else "")
            i += 1
            continue
        pair = s[i:i + 2]
        if pair in _DIGRAPHS:
            roma, i = _DIGRAPHS[pair], i + 2
        elif ch in _KANA:
            roma, i = _KANA[ch], i + 1
        else:
            return None
        if prev_n and roma[0] in "aeiouy":
            out[-1] = "n'"
        if double:
            if roma.startswith("ch"):
                roma = "t" + roma
            elif roma[0] not in "aeioun":
                roma = roma[0] + roma
        double = False          # un っ ne vaut que pour la syllabe qui le suit
        out.append(roma)
        prev_n = roma == "n"
    return "".join(out)


def check_word(word, reading):
    """((mot, lecture), None) normalisés, ou (None, raison du rejet).

    Jumeau de cockpit/lib/mediatheque-view.js::jpCheckWord, mêmes règles.
    """
    word = (word or "").strip()
    if not word or not JP_WORD.match(word):
        return None, "caractères non japonais"
    if KATA_ONLY.match(word):
        return None, "emprunt en katakana"
    reading = to_hiragana(word) if KANA_ONLY.match(word) else to_hiragana((reading or "").strip())
    if not reading or not HIRA_READING.match(reading):
        return None, "lecture hors hiragana"
    return (word, reading), None


def clean_words(raw, native, verbose=False, stats=None):
    """Valide la sortie du modèle contre le titre réel et les contrôles mécaniques.

    Le garde-fou historique reste le premier : on jette tout mot absent du
    titre natif. C'est la seule protection efficace contre une hallucination
    plausible, et elle est vérifiable sans dictionnaire. `stats` (dict
    optionnel) compte les rejets par raison, pour le journal.
    """
    if not isinstance(raw, list):
        return []
    out, seen = [], set()
    for item in raw[:MAX_WORDS_PER_TITLE]:
        if not isinstance(item, dict):
            continue
        word = (item.get("word") or "").strip()
        meaning = (item.get("meaning_fr") or "").strip()
        if not word or not meaning:
            continue
        reason = None
        if word not in native:      # ← hallucination : le mot n'est pas dans le titre
            reason = "absent du titre"
        else:
            checked, reason = check_word(word, item.get("reading"))
        if reason:
            if stats is not None:
                stats[reason] = stats.get(reason, 0) + 1
            if verbose:
                print(f"      ✗ rejeté ({reason}) : {word}")
            continue
        word, reading = checked
        if word in seen:
            continue
        seen.add(word)
        out.append({
            "word": word,
            "reading": reading,
            "romaji": kana_to_romaji(reading),
            "meaning_fr": meaning,
            "sort_order": len(out),
        })
    return out


# ── Qui traiter ─────────────────────────────────────────────────
def has_learnable_chars(native):
    return bool(LEARNABLE_CHARS.search(native or ""))


def _parse_ts(value):
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except (TypeError, ValueError):
        return None


def should_attempt(franchise, now, force=False):
    """Faut-il appeler le modèle aujourd'hui pour une franchise SANS mot ?

    Nouvelle (ajoutée il y a moins de NEW_FRANCHISE_DAYS) : oui, chaque jour,
    le premier appel peut échouer. Plus ancienne : elle a déjà été tentée et
    n'a rien donné ; on ne retente qu'une fois par semaine, le jour tiré de son
    identifiant (réparti, déterministe, sans rien stocker).
    """
    if force:
        return True
    added = _parse_ts(franchise.get("added_at"))
    if added is None or now - added < timedelta(days=NEW_FRANCHISE_DAYS):
        return True
    try:
        slot = int(str(franchise.get("id", "")).replace("-", "")[:8], 16) % 7
    except ValueError:
        return True
    return slot == now.weekday()


def _genai_client(api_key):
    from google import genai   # import tardif : --recheck n'en a pas besoin
    return genai.Client(api_key=api_key)


def recheck(url, headers, dry_run, verbose):
    """Applique les contrôles mécaniques aux mots déjà en base, sans Gemini.

    Rejeté → ligne supprimée ; lecture ou romaji corrigés → ligne réécrite.
    Une franchise qui perd tous ses mots sera retentée par le run nominal
    (une fois par semaine, voir should_attempt).
    """
    rows = sb_get(url, headers, "jp_words", "select=id,franchise_id,word,reading,romaji,meaning_fr,sort_order")
    to_delete, to_fix = [], []
    for r in rows:
        checked, reason = check_word(r.get("word"), r.get("reading"))
        if reason:
            to_delete.append(r)
            if verbose:
                print(f"  ✗ {r.get('word')} ({reason})")
            continue
        word, reading = checked
        romaji = kana_to_romaji(reading)
        if reading != r.get("reading") or romaji != r.get("romaji"):
            to_fix.append({"franchise_id": r["franchise_id"], "word": word, "reading": reading,
                           "romaji": romaji, "meaning_fr": r["meaning_fr"], "sort_order": r.get("sort_order") or 0})
            if verbose:
                print(f"  ~ {word} : {r.get('reading')} → {reading} · {r.get('romaji')} → {romaji}")
    print(f"Recheck : {len(rows)} mots · {len(to_delete)} à retirer · {len(to_fix)} à corriger")
    if dry_run:
        print("[dry-run] aucune écriture en base")
        return 0
    for r in to_delete:
        sb_delete(url, headers, "jp_words", f"id=eq.{r['id']}")
    if to_fix:
        sb_upsert(url, headers, "jp_words", to_fix, "franchise_id,word")
    print("✓ base corrigée")
    return 0


def main():
    dry_run = "--dry-run" in sys.argv
    force = "--force" in sys.argv
    verbose = "--verbose" in sys.argv
    limit = None
    if "--limit" in sys.argv:
        i = sys.argv.index("--limit") + 1
        if i >= len(sys.argv) or not sys.argv[i].isdigit():
            print("FATAL: --limit attend un entier")
            sys.exit(1)
        limit = int(sys.argv[i])

    url, headers = sb_env()
    if "--recheck" in sys.argv:
        return recheck(url, headers, dry_run, verbose)

    api_key = os.environ.get("GEMINI_API_KEY")
    if not api_key:
        print("FATAL: GEMINI_API_KEY manquant")
        sys.exit(1)

    franchises = sb_get(url, headers, "media_franchises",
                        "select=id,title_native,title_romaji,genres,media_type,added_at&order=added_at.asc")
    # On ne traite que l'anime : un film TMDB a un title_native qui n'est pas
    # forcément japonais (un film coréen ou français y atterrit aussi).
    franchises = [f for f in franchises
                  if f.get("media_type") == "anime"
                  and f.get("title_native")
                  and JP_CHARS.search(f["title_native"])]

    done = set()
    if not force:
        existing = sb_get(url, headers, "jp_words", "select=franchise_id")
        done = {r["franchise_id"] for r in existing}

    now = datetime.now(timezone.utc)
    pending = [f for f in franchises if f["id"] not in done]
    no_kanji = [f for f in pending if not has_learnable_chars(f["title_native"])]
    todo = [f for f in pending if has_learnable_chars(f["title_native"]) and should_attempt(f, now, force)]
    deferred = len(pending) - len(no_kanji) - len(todo)
    if limit:
        todo = todo[:limit]

    print("=" * 60)
    print("🇯🇵 VOCABULAIRE JAPONAIS — Médiathèque")
    print(f"   {len(franchises)} franchises anime · {len(done)} déjà traitées · {len(todo)} à faire"
          f" · {len(no_kanji)} sans kanji ni hiragana (écartées sans appel)"
          f" · {deferred} retentées un autre jour de la semaine")
    print("=" * 60)

    if not todo:
        print("\nRien à faire.")
        return 0

    client = _genai_client(api_key)
    total_words = 0
    failures = 0
    rejected = {}

    for i, fr in enumerate(todo, 1):
        native = fr["title_native"]
        head = f"[{i}/{len(todo)}] franchise {short_id(fr['id'])}"
        if verbose:
            head += f" · {fr.get('title_romaji') or native} · {native}"

        prompt = PROMPT.format(
            native=native,
            romaji=fr.get("title_romaji") or "—",
            genres=", ".join(fr.get("genres") or []) or "—",
            max_words=MAX_WORDS_PER_TITLE,
        )

        try:
            resp = ask_gemini(client, url, headers, "jp_vocab_sync.py", "vocabulaire", MODEL, prompt)
            words = clean_words(safe_json_parse(resp.text), native, verbose=verbose, stats=rejected)
        except Exception as exc:
            print(f"{head} : échec Gemini ({type(exc).__name__})")
            failures += 1
            time.sleep(THROTTLE_S)
            continue

        print(f"{head} : {len(words)} mot(s) retenu(s)")
        if verbose:
            for w in words:
                print(f"      · {w['word']:8} {w['reading'] or '':10} {w['romaji'] or '':12} {w['meaning_fr']}")

        if words and not dry_run:
            rows = [{**w, "franchise_id": fr["id"]} for w in words]
            sb_upsert(url, headers, "jp_words", rows, "franchise_id,word")

        total_words += len(words)
        time.sleep(THROTTLE_S)

    print("\n" + "=" * 60)
    print(f"✓ {total_words} mots extraits sur {len(todo)} franchises"
          + (f" · {failures} échec(s)" if failures else "")
          + (" · rejets : " + ", ".join(f"{k} {v}" for k, v in sorted(rejected.items())) if rejected else ""))
    if dry_run:
        print("[dry-run] mots non enregistrés")
    if failures == len(todo):
        print("FATAL: aucun appel Gemini n'a abouti")
        return 1
    return 0


if __name__ == "__main__":
    # Console Windows en cp1252 : les kana du journal la feraient planter.
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass
    sys.exit(main())
