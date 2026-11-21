"""Lists the French left in the interface source: string literals (comments excluded) that look French.
Usage: python3 tools/find-french.py  (exit code 1 when something is found). French belongs only in
src/ui/i18n-fr.json, data-fr attributes and the French branches of electron/*.cjs."""
import re, glob, sys
FR_WORDS = r"le|la|les|des|une|du|et|pour|avec|sur|dans|pas|est|sont|aux|au|ce|cette|ces|vous|votre|vos|ne|plus|objet|objets|fichier|fichiers|choisir|ajouter|supprimer|enregistrer|ouvrir|fermer|annuler|aucun|aucune|taille|couleur|couleurs|forme|formes|texte|largeur|hauteur|profondeur|épaisseur|pouce|pied|réparer|activé|désactivé|oui|non|lisses?|filaire|rendu|bords?|nouveau|nouvelle|modèle|scène|paramètres|outil|outils|insérer|sélection|faces?|police|absente?|nom|titre|concepteur|mur|murs|minimal|sommets?|cousus?|copie|groupe|valide|motif|vide|rayon|interne|analyser|surplombs|lignes|trous|coques"
FR = re.compile(r"[éèêàùçôîâœûëï]|\b(" + FR_WORDS + r")\b", re.I)
# English words that also match the French list
SAFE = re.compile(r"^(face|faces|plus|non|ce|la)$", re.I)
LIT = re.compile(r"'((?:[^'\\\n]|\\.)*)'|\"((?:[^\"\\\n]|\\.)*)\"|`((?:[^`\\]|\\.)*)`", re.S)
def strip_comments(s):
    out, i, n = [], 0, len(s)
    while i < n:
        c = s[i]
        if c in "'\"`":
            j = i + 1
            while j < n and s[j] != c:
                j += 2 if s[j] == '\\' else 1
            out.append(s[i:j + 1]); i = j + 1
        elif s.startswith('//', i) and (i == 0 or s[i-1] != ':'):
            j = s.find('\n', i); j = n if j < 0 else j; out.append(' ' * (j - i)); i = j
        elif s.startswith('/*', i):
            j = s.find('*/', i + 2); j = n if j < 0 else j + 2
            out.append(re.sub(r'[^\n]', ' ', s[i:j])); i = j
        else:
            out.append(c); i += 1
    return ''.join(out)
# bidi.ts holds Unicode class names (ET) and quote characters, not interface text.
files = sorted(f for f in glob.glob('src/**/*.ts', recursive=True) if not f.endswith('bidi.ts')) + ['index.html']
ALLOWED = {'Inverser', 'Ancrage', 'Alignement', 'Français'}
found = 0
for f in files:
    s = open(f, encoding='utf-8').read()
    if f.endswith('.ts'): s = strip_comments(s)
    else: s = re.sub(r'<!--.*?-->', '', s, flags=re.S)
    for m in LIT.finditer(s):
        body = next(g for g in m.groups() if g is not None)
        # Texts nested in ${…} expressions are checked too (quotes inside a template).
        text = body
        hits = [w for w in FR.findall(text)] if FR.search(text) else []
        words = [h for h in re.findall(FR, text) if h and not SAFE.match(h)]
        acc = re.search(r"[éèêàùçôîâœûëï]", text)
        if acc or words:
            ctx = s[max(0, m.start()-60):m.start()]
            # Allowed: own French of a label (data-fr, last argument of sw / switchToggle), language names.
            # Also allowed: a text that picks its language itself before the dictionary loads (`fr ? … : …`).
            before = s[max(0, m.start() - 20):m.start()]
            if 'data-fr' in m.group(0) or 'fr ? ' in m.group(0) or re.search(r'\bfr\s*\?\s*$', before) or m.group(0)[1:-1] in ALLOWED:
                continue
            line = s.count('\n', 0, m.start()) + 1
            print(f"{f}:{line}: {m.group(0)[:160]}"); found += 1
print(f"{found} French text(s) found", file=sys.stderr)
sys.exit(1 if found else 0)
