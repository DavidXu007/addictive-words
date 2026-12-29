# -*- coding: utf-8 -*-
"""把 ECDICT 转换成单词抽卡游戏的卡包数据。
分档依据 ECDICT 的 tag 字段；稀有度依据当代语料库词频（frq），
每个卡包内部按词频分位：最高频 55% 普通 / 25% 稀有 / 15% 史诗 / 5% 传说。
"""
import csv, json, os, re, sys

csv.field_size_limit(50 * 1024 * 1024)
BASE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(BASE, 'ecdict.csv')
OUT = os.path.join(BASE, 'packs.js')

PACKS = [
    dict(id='zk',   name='青铜包 · 中考',   tags={'zk'},                         cap=2200, color='#8a94a6', icon='铜'),
    dict(id='gk',   name='白银包 · 高考',   tags={'gk'},                         cap=3800, color='#4a9eff', icon='银'),
    dict(id='cet',  name='黄金包 · 四六级', tags={'cet4','cet6'},                 cap=4600, color='#ffb020', icon='金'),
    dict(id='ky',   name='铂金包 · 考研',   tags={'ky'},                         cap=4000, color='#9fe8df', icon='铂'),
    dict(id='ielts',name='钻石包 · 雅思托福',tags={'ielts','toefl'},              cap=4600, color='#b45aff', icon='钻'),
    dict(id='gre',  name='传说包 · GRE',    tags={'gre'},                        cap=5200, color='#f2c96b', icon='传'),
]

STOPWORDS = set('''the a an and or but if so of to in on at by for with from as is are was were be been being
this that these those it its he she they them we you i my your our their his her not no do does did have has had
will would can could should may might must into out up down over under than then there here what which who whom
one two three all any some more most much many very just also only even still can
w l take get go give make see know think want need feel say tell ask read room outside pill check
period yes yep nah nope ok okay'''.split())

THEMES = {
    'movie': dict(name='影视包 · 银幕', color='#ff7b72', icon='影', words='''cinema actor actress director script screenplay scene plot trailer blockbuster sequel premiere
genre documentary animation subtitles dubbed caption storyline character cameo budget boxoffice studio producer
fanfare theatrical adaptation remake franchise series episode season pilot finale scriptwriter cinematography
backstage rehearsal costume makeup prop lighting soundtrack composer orchestra license sequel prequel
melodrama thriller comedy romance sci-fi fantasy horror mystery suspense drama narrative monologue dialogue
spotlight audition debut Oscar Academy Award red carpet ceremony critic review rating audience
frame shot closeup zoom camera lens focus angle cut montage fade transition specialeffects stunt
iconic classic masterpiece blockbuster flop hit nominated win award festival'''),
    'music': dict(name='歌词包 · 旋律', color='#ff9ec4', icon='乐', words='''melody rhythm chorus verse lyrics tempo harmony tune band concert album track
guitar piano violin drum bass keyboard saxophone flute cello harp orchestra conductor
sing song singer songwriter composer vocal voice choir note scale chord pitch beat
acoustic electric instrumental classic jazz blues rock pop folk rap hip hop electronic
stage tour microphone speaker headphone amp recording studio mixing master producer
ballad anthem single ep record vinyl playlist streaming stream radio podcast
emotion feeling heart soul love longing missing lonely dream hope wish rain wind
sunset sunrise moon star sky ocean river mountain spring summer autumn winter
dance groove move sway swaying bounce clap snap'''),
    'code': dict(name='极客包 · 代码', color='#6ee0a4', icon='码', words='''algorithm function variable loop array object class method property parameter argument
return value boolean string integer float double null undefined async await promise callback
debug compile build deploy runtime memory heap stack thread process buffer cache
api endpoint request response header status json xml yaml http https tcp udp socket
database query table index transaction schema migrate backup restore replication
repository commit branch merge rebase pull push clone fork issue release tag
framework library module package dependency import export interface type enum
binary bitwise operator expression statement syntax semantic grammar parser lexer
encrypt decrypt hash salt token authentication authorization session cookie
linux shell terminal command process kernel filesystem permission user group
docker container image kubernetes cluster node service ingress volume network
virtual machine cloud server hosting domain dns ssl certificate cdn latency
regex pattern match search replace split join map filter reduce sort reverse'''),
    'food': dict(name='美食包 · 烟火', color='#ffc46b', icon='食', words='''cuisine recipe ingredient flavor taste delicious tasty savory spicy hot sour sweet bitter salty
aroma fragrant fresh tender juicy crispy crunchy soft smooth creamy rich
breakfast lunch dinner supper snack dessert appetizer main course starter beverage drink
rice noodle bread toast butter cheese milk cream yogurt egg meat beef pork chicken lamb fish seafood
vegetable potato tomato carrot onion garlic ginger pepper cucumber lettuce mushroom
fruit apple banana orange grape strawberry peach pear watermelon mango lemon cherry
soup stew roast grill fry bake boil steam stir fry braised smoked pickled
sauce seasoning spice herb cinnamon vanilla basil mint parsley oregano
coffee tea wine beer juice soda water cocktail
restaurant menu chef cook waiter order bill tip reservation takeaway delivery
kitchen stove oven pan pot knife cutting board fridge freezer'''),
    'slang': dict(name='俚语包 · 街头', color='#ff8fd0', icon='潮', words='''awesome cool lit fire sick dope rad chill vibe chillax hangout
sus sketchy shady dodgy sketch suspicious
flex showoff brag humblebrag clout influence
ghost ghosting ignore vanish flake bail
cringy cringe awkward lame corny cheesy
yeet yoink yeety boop bop zip zap
lowkey highkey kinda sorta literally basically honestly
nah yep yup nope gotta wanna gonna kinda lemme gimme
bros bro broski dude buddy mate pal homie squad crew
lit AF LOL OMG BRB IDK IMO TBH FYI DM
rizz cap facts straightup_period slay serve
salty butthurt triggered meltdown
win winwin lose clutch comeback
epic legendary insane wild crazy mental
chill pill vibe check mood energy
touch grass go outside read the room
low effort high effort tryhard sweat
sheesh dang shoot oops whoops
banger bop slapper bops
W L W Take L Take dub
ratio oof yikes ryh no cap'''),
}

def clean_phonetic(p):
    return (p or '').strip().strip('/').replace('\n',' ').strip()

def clean_trans(t, limit=42):
    if not t:
        return ''
    lines = [re.sub(r'^\[[^\]]+\]\s*', '', x).strip() for x in t.split('\\n') if x.strip()]
    lines = [x for x in lines if x]
    if not lines:
        return ''
    s = lines[0]
    if len(s) > limit:
        s = s[:limit-1] + '…'
    return s

def freq_key(row):
    try:
        f = int(row.get('frq') or 0)
    except ValueError:
        f = 0
    if f <= 0:
        return 10 ** 9
    return f

def rarity_by_index(i, n):
    p = i / max(1, n - 1)
    if p < 0.55: return 0
    if p < 0.80: return 1
    if p < 0.95: return 2
    return 3

def main():
    print('reading', SRC, flush=True)
    buckets = {p['id']: [] for p in PACKS}
    theme_words = {}
    for tid, t in THEMES.items():
        theme_words[tid] = set(w for w in t['words'].lower().split() if w not in STOPWORDS and len(w) >= 3)
    theme_found = {tid: {} for tid in THEMES}
    total = 0
    with open(SRC, encoding='utf-8', newline='') as f:
        rd = csv.DictReader(f)
        for row in rd:
            total += 1
            w = (row.get('word') or '').strip()
            if not w or not re.fullmatch(r"[A-Za-z][A-Za-z\-' ]{0,38}", w):
                continue
            tags = set((row.get('tag') or '').split())
            ph = clean_phonetic(row.get('phonetic'))
            tr = clean_trans(row.get('translation'))
            if not tr:
                continue
            item = dict(w=w, p=ph, d=tr, f=freq_key(row))
            for p in PACKS:
                if tags & p['tags']:
                    buckets[p['id']].append(item)
            lw = w.lower()
            for tid, ws in theme_words.items():
                if lw in ws and lw not in theme_found[tid]:
                    theme_found[tid][lw] = item
    print('total rows', total, flush=True)

    result = []
    for p in PACKS:
        arr = buckets[p['id']]
        seen = {}
        for it in arr:
            k = it['w'].lower()
            if k not in seen or it['f'] < seen[k]['f']:
                seen[k] = it
        arr = sorted(seen.values(), key=lambda x: x['f'])[:p['cap']]
        out = []
        for i, it in enumerate(arr):
            out.append([it['w'], it['p'], it['d'], rarity_by_index(i, len(arr))])
        print(p['id'], len(arr), 'rarities', [sum(1 for x in out if x[3]==r) for r in range(4)], flush=True)
        result.append(dict(id=p['id'], name=p['name'], color=p['color'], icon=p['icon'],
                           kind='exam', words=out))

    for tid, t in THEMES.items():
        found = theme_found[tid]
        seen = {}
        for lw, it in found.items():
            seen[lw] = it
        arr = sorted(seen.values(), key=lambda x: x['f'])
        if not arr:
            print('theme empty', tid, flush=True)
            continue
        mid = len(arr)//2
        out = []
        for i, it in enumerate(arr):
            # 主题包按词频对半分档，稀有度稍微宽松
            q = i / max(1, len(arr)-1)
            r = 0 if q < 0.45 else (1 if q < 0.72 else (2 if q < 0.92 else 3))
            out.append([it['w'], it['p'], it['d'], r])
        print('theme', tid, len(arr), flush=True)
        result.append(dict(id=tid, name=t['name'], color=t['color'], icon=t['icon'],
                           kind='theme', words=out))

    js = 'window.WORD_PACKS=' + json.dumps(result, ensure_ascii=False, separators=(',',':')) + ';'
    with open(OUT, 'w', encoding='utf-8') as g:
        g.write(js)
    print('wrote', OUT, os.path.getsize(OUT)//1024, 'KB', flush=True)

if __name__ == '__main__':
    main()
