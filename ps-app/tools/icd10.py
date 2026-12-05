#!/usr/bin/env python3
"""Il catalogo ICD-10-IM della casella «Diagnosi ICD-10…» delle Dimissioni (src/core/78-diagnosi.js).

Dai due file UFFICIALI del Ministero della Salute (xlsx) al file che l'estensione porta con sé:

  python3 -I tools/icd10.py \\
      --elenco   ElencoSist_ICD10IM_v2025-Delta1.0.xlsx \\
      --speciale TabellaTranscod_Speciale_ICD10IM-ICD9CM_v2025-Delta1.0.xlsx \\
      [--gamma-codici tools/icd10-gamma2.1-codici.txt] [--out extension/icd10]

scrive  <out>/icd10-im.json  e  <out>/LICENZA-ICD10-IM.txt.  Stessi ingressi -> stessi byte.
Solo la libreria standard (uno xlsx e' uno zip di XML): gira quando esce una versione nuova, non in CI.
I file del Ministero sono DATI: si leggono, non si esegue niente (nessuna formula, nessuna macro).

Il catalogo (i testi ALLA LETTERA, com'e' nella cella: spazi, NBSP e a capo li pulisce il pannello solo
per mostrare e cercare):
  { v: 2, nome, versione, validita, passaggio, fonti: [titolo elenco, titolo transcodifica],
    citazioni: { elenco, transcodifica },  note: { elenco, transcodifica }  (la riga 2 di ogni file),
    licenza, licenzaUrl,
    padri: { codice: [inclusioni, padre] },        (gli antenati cat 3/4/5..., non capitoli e blocchi)
    voci:  [[codice, titolo, icd9, inclusioni, padre, segno]] }
  - voci: i codici terminali (colonna «Codice Terminale» = 1), nell'ordine del file;
  - icd9: la cella della Transcodifica Speciale com'e' (col punto; J45.8 porta «493.00;493.10»);
  - inclusioni: la cella «Inclusioni» com'e' ("" se vuota);
  - segno: 0; 1 = «dal 2027» (terminale nuovo: nella gamma 2.1 non c'era; non per le cause esterne
    V W X Y, che la copia della gamma non aveva affatto); 2 = «fino al 2026» (terminale nella gamma 2.1,
    nella Delta c'e' ancora ma non e' piu' terminale: entra col titolo della Delta). I codici della gamma
    che nella Delta non esistono piu' restano fuori.

--gamma-codici: l'elenco dei codici terminali della gamma 2.1 (un codice per riga; solo codici, un fatto).
--gamma-da-dx <dx.json> <uscita.txt>: lo ricava da una copia [[codice, testo, icd9]] e basta (i testi no).
"""
import argparse, json, os, re, sys, zipfile
import xml.etree.ElementTree as ET

M = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
R_ID = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id'
LICENZA = 'CC BY-NC-ND 4.0'
LICENZA_URL = 'https://creativecommons.org/licenses/by-nc-nd/4.0/'
PASSAGGIO = '2027-01-01'   # il primo giorno della Delta (colonna «Periodo di validita'»)


def _col(ref):
    n = 0
    for c in re.match(r'[A-Z]+', ref).group(0):
        n = n * 26 + ord(c) - 64
    return n - 1


def _testo(si):
    # una stringa condivisa o in linea: i suoi <t>, anche a pezzi (rich text); la fonetica <rPh> no
    out = []
    for ch in si:
        if ch.tag == M + 't':
            out.append(ch.text or '')
        elif ch.tag == M + 'r':
            out.extend(t.text or '' for t in ch.findall(M + 't'))
    return ''.join(out)


def righe_xlsx(path):
    """Le righe del primo foglio: [(numero, [valori stringa o None])]. Il valore e' quello salvato, mai calcolato."""
    z = zipfile.ZipFile(path)
    nomi = set(z.namelist())
    condivise = []
    if 'xl/sharedStrings.xml' in nomi:
        condivise = [_testo(si) for si in ET.fromstring(z.read('xl/sharedStrings.xml')).findall(M + 'si')]
    wb = ET.fromstring(z.read('xl/workbook.xml'))
    rels = {r.get('Id'): r.get('Target') for r in ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))}
    t = rels[wb.find(M + 'sheets')[0].get(R_ID)].lstrip('/')
    t = t if t.startswith('xl/') else 'xl/' + t
    out = []
    for row in ET.fromstring(z.read(t)).iter(M + 'row'):
        vals = {}
        for c in row.findall(M + 'c'):
            v, tipo = c.find(M + 'v'), c.get('t')
            if tipo == 's':
                val = condivise[int(v.text)] if v is not None else None
            elif tipo == 'inlineStr':
                i = c.find(M + 'is')
                val = _testo(i) if i is not None else None
            else:
                val = v.text if v is not None else None
            vals[_col(c.get('r'))] = val
        n = max(vals) + 1 if vals else 0
        out.append((int(row.get('r')), [vals.get(i) for i in range(n)]))
    return out


def citazione(nota):
    m = re.search(r'va citato come segue:\s*"([^"]+)"', nota or '')
    if not m:
        sys.exit('la riga 2 non contiene la citazione («va citato come segue: "…"»)')
    return m.group(1)


def costruisci(elenco, speciale, gamma):
    E, S = righe_xlsx(elenco), righe_xlsx(speciale)
    if not (E[2][1][:3] == ['Identificativo', 'Codice', 'Titolo '] and str(E[2][1][6]).startswith('Codice Terminale')
            and E[2][1][10] == 'Inclusioni'):
        sys.exit("l'Elenco sistematico non ha le colonne attese (riga 3)")
    if not (str(S[2][1][1]).startswith('Codice ICD-10-IM') and S[2][1][3] == 'Codice ICD-9-CM'):
        sys.exit('la Transcodifica Speciale non ha le colonne attese (riga 3)')
    righe = [(v + [None] * 17)[:17] for _, v in E[3:] if v and v[1]]
    per = {v[1]: v for v in righe}
    if len(per) != len(righe):
        sys.exit("l'Elenco ha codici ripetuti")
    icd9 = {}
    for _, v in S[3:]:
        v = (v + [None] * 6)[:6]
        if v[1] and v[3]:
            if v[1] in icd9:
                sys.exit('la Transcodifica ha un codice ripetuto: %s' % v[1])
            icd9[v[1]] = v[3]
    tipo = lambda v: (v[3] or '').strip()
    padre = lambda v: (v[4] or '').strip()
    su = lambda c: c in per and tipo(per[c]) not in ('chapter', 'block')
    terminale = lambda v: (v[6] or '').strip() == '1'

    voci, padri = [], {}
    def segna_antenati(c):
        while su(c) and c not in padri:
            p = padre(per[c])
            padri[c] = [per[c][10] or '', p if su(p) else '']
            c = p
    for v in righe:
        c = v[1]
        if terminale(v):
            segno = 1 if gamma is not None and c not in gamma and c[0] not in 'VWXY' else 0
        elif gamma is not None and c in gamma:
            segno = 2
        else:
            continue
        p = padre(v)
        voci.append([c, v[2] or '', icd9.get(c, ''), v[10] or '', p if su(p) else '', segno])
        segna_antenati(p)
    padri = {k: padri[k] for k in sorted(padri)}
    titolo_el, titolo_sp = E[0][1][0], S[0][1][0]
    m = re.search(r'versione\s+(.+)$', titolo_el)
    validita = sorted({(v[16] or '').strip() for v in righe if v[16]})
    return {
        'v': 2, 'nome': 'ICD-10-IM', 'versione': m.group(1).strip() if m else '',
        'validita': validita[0] if len(validita) == 1 else ' · '.join(validita), 'passaggio': PASSAGGIO,
        'fonti': [titolo_el, titolo_sp],
        'citazioni': {'elenco': citazione(E[1][1][0]), 'transcodifica': citazione(S[1][1][0])},
        'note': {'elenco': E[1][1][0], 'transcodifica': S[1][1][0]},
        'licenza': LICENZA, 'licenzaUrl': LICENZA_URL,
        'padri': padri, 'voci': voci,
    }


def testo_licenza(cat):
    return ('Il catalogo ICD-10-IM di PS Assist (icd10-im.json) riporta, alla lettera, codici, titoli e inclusioni\n'
            "dell'Elenco sistematico e i codici ICD-9-CM della Tabella di transcodifica speciale, versione %s,\n"
            'senza modifiche. PS Assist li usa per cercarli e copiarne il codice; non sono in vendita.\n\n'
            'Citazioni:\n- %s\n- %s\n\nLicenza: %s — %s\n\n'
            'Note dei file originali (riga 2):\n\n%s\n\n---\n\n%s\n') % (
        cat['versione'], cat['citazioni']['elenco'], cat['citazioni']['transcodifica'], cat['licenza'], cat['licenzaUrl'],
        cat['note']['elenco'], cat['note']['transcodifica'])


def main():
    a = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    a.add_argument('--elenco')
    a.add_argument('--speciale')
    a.add_argument('--gamma-codici')
    a.add_argument('--gamma-da-dx', nargs=2, metavar=('DX_JSON', 'USCITA_TXT'))
    a.add_argument('--out', default='extension/icd10')
    x = a.parse_args()
    if x.gamma_da_dx:
        dx = json.load(open(x.gamma_da_dx[0], encoding='utf-8'))
        codici = sorted({str(v[0]) for v in dx if isinstance(v, list) and v and isinstance(v[0], str)})
        with open(x.gamma_da_dx[1], 'w', encoding='utf-8', newline='\n') as f:
            f.write(''.join(c + '\n' for c in codici))
        print(len(codici), 'codici ->', x.gamma_da_dx[1])
        return
    if not (x.elenco and x.speciale):
        a.error('servono --elenco e --speciale')
    gamma = None
    if x.gamma_codici:
        gamma = {l.strip() for l in open(x.gamma_codici, encoding='utf-8') if l.strip()}
    cat = costruisci(x.elenco, x.speciale, gamma)
    os.makedirs(x.out, exist_ok=True)
    with open(os.path.join(x.out, 'icd10-im.json'), 'w', encoding='utf-8', newline='\n') as f:
        json.dump(cat, f, ensure_ascii=False, separators=(',', ':'))
        f.write('\n')
    with open(os.path.join(x.out, 'LICENZA-ICD10-IM.txt'), 'w', encoding='utf-8', newline='\n') as f:
        f.write(testo_licenza(cat))
    n = lambda s: sum(1 for v in cat['voci'] if v[5] == s)
    print('%d voci: %d terminali (%d «dal 2027»), %d «fino al 2026»; %d antenati -> %s' % (
        len(cat['voci']), n(0) + n(1), n(1), n(2), len(cat['padri']), os.path.join(x.out, 'icd10-im.json')))


if __name__ == '__main__':
    main()
