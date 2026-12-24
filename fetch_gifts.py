"""Downloads gift models and symbols from the open library and shrinks them for the prototype."""
import base64, json, os, re, subprocess, urllib.parse
from PIL import Image
CDN = 'https://cdn.changes.tg/gifts'
# (gift, model, backdrop, symbol, number). Telegram rules that are easy to break:
#   model    - not Original: an upgraded gift always has its own look;
#   backdrop - one of those this gift has, see api.changes.tg/backdrops/<gift>. The last 20 of the 80 backdrops (LATE)
#              were added later and older gifts do not have them (an Astral Shard on Celtic Blue does not exist);
#   number   - within the issued quantity shown on t.me/nft/<Gift>-1.
STRIP = [('Eternal Rose','Twilight Mist','Black','Dolphin',22103),('Astral Shard','Galactite','Sapphire','Diamond',3318),('Plush Pepe','Midas Pepe','Emerald','Bubble Tea',1204),
         ('Diamond Ring','Royal Purple','Electric Purple','Crown',18276),('Toy Bear','Panda','Persimmon','Balloon',30915),('Crystal Ball','Skullberry','Raspberry','Dragonfly',12487),
         ("Durov's Cap",'Honey Bee','Amber','Car',2741)]
S = {g[0]: g for g in STRIP}
GRID = [S['Eternal Rose'],S['Plush Pepe'],S['Astral Shard'],S['Diamond Ring'],S['Toy Bear'],('Homemade Cake','Cherry Kiss','Pacific Cyan','Cherry',3862),
        S["Durov's Cap"],S['Crystal Ball'],('Lush Bouquet','Butterflies','Midnight Blue','Blossom',2915),
        ('Lol Pop','Watermelon','Pacific Green','Candy',3407),('Mad Pumpkin','Disco Ball','Burgundy','Ghost',1688),('Stellar Rocket','Soap Bubbles','Cobalt Blue','Earth',2350),
        ('Kissed Frog','Starry Night','Indigo Dye','Crown',1573),('Victory Medal','Crystal Trophy','Turquoise','Coin',2046),('Spiced Wine','Aquarium','Sky Blue','Cherry',3190),
        ('Electric Skull','Solar Stone','Copper','Bone',2768),('Ion Gem','Fireworks','Onyx Black','Diamond',1937),('Snow Globe','Lavender','Lavender','Snowflake',3521),
        ('Mighty Arm','Crystal Fist','Neon Blue','Anchor',1126),('Sakura Flower','Big Bang','Fandango','Butterfly',2489),('Mini Oscar','Nebula','Grape','Crown',1842),
        ('Loot Bag','Jade Serpent','Hunter Green','Coin',1311),('Jelly Bunny','Juicy Mint','Mint Green','Carrot',3074),('Record Player','Neon Disco','Electric Indigo','Cherry',2213),
        ('Top Hat','Starlight','Navy Blue','Diamond',1759),('Swiss Watch','Galactic Year','Midnight Blue','Crown',2632),('Magic Potion','Supernova','Strawberry','Ghost',1498)]
LATE = {'Marine Blue','Tactical Pine','Gunship Green','Dark Green','Seal Brown','Rifle Green','Ranger Green','Camo Green','Feldgrau','Gunmetal','Deep Cyan','Mexican Pink','Tomato','Fire Engine','Celtic Blue','Old Gold','Burnt Sienna','Carmine','Mustard','French Violet'}
ISSUED = {'Plush Pepe':2825,"Durov's Cap":4710,'Astral Shard':5715,'Diamond Ring':32316,'Toy Bear':56222,'Crystal Ball':26867,'Mighty Arm':3833,'Ion Gem':4537,'Mini Oscar':4897}
for name, model, backdrop, _, number in STRIP + GRID:
    assert model != 'Original' and backdrop not in LATE and number <= ISSUED.get(name, 22103 if name == 'Eternal Rose' else 4000), (name, model, backdrop, number)
def get(url):
    path = 'raw/' + urllib.parse.quote(url, safe='')[-150:]
    if not os.path.exists(path):
        subprocess.run(['curl', '-sSf', '-o', path, url], check=True)
    return Image.open(path)
def slug(s): return ''.join(c for c in s.lower() if c.isalnum())
def models(folder):
    page = subprocess.run(['curl', '-sSf', f'{CDN}/patterns/{urllib.parse.quote(folder)}/png/'], capture_output=True, text=True).stdout
    return [urllib.parse.unquote(x.split('/')[-1])[:-4] for x in re.findall(r'href="([^"]+\.png)"', page)]
import shutil
shutil.rmtree('assets/gift', ignore_errors=True); shutil.rmtree('assets/symbol', ignore_errors=True)
os.makedirs('raw', exist_ok=True); os.makedirs('assets/gift', exist_ok=True); os.makedirs('assets/symbol', exist_ok=True)
fixed = {}
def item(g):
    folder, model, backdrop, symbol, number = g
    m, s = slug(folder + model), slug(folder + symbol)
    q = urllib.parse.quote
    if not os.path.exists(f'assets/gift/{m}.webp'):
        get(f'{CDN}/models/{q(folder)}/png/{q(model)}.png').convert('RGBA').resize((264, 264), Image.LANCZOS).save(f'assets/gift/{m}.webp', quality=88, method=6)
    try: im = get(f'{CDN}/patterns/{q(folder)}/png/{q(symbol)}.png')
    except Exception:
        names = models(folder); symbol = next((n for n in ('Diamond','Crown','Cherry','Bunny','Candle','Bubbles','Moon') if n in names), names[0]); s = slug(folder + symbol)
        print('symbol replaced:', folder, '->', symbol); im = get(f'{CDN}/patterns/{q(folder)}/png/{q(symbol)}.png')
    a = im.convert('RGBA').resize((96, 96), Image.LANCZOS)
    a.save(f'assets/symbol/{s}.webp', quality=80, method=6)
    return {'model': m, 'symbol': s, 'backdrop': backdrop, 'name': folder, 'number': number}
data = {'strip': [item(g) for g in STRIP], 'grid': [item(g) for g in GRID]}
# Images go straight into gifts.json: one file instead of fifty. The gift and symbol folders are not needed after that.
for key, folder in (('image', 'assets/gift'), ('symbol', 'assets/symbol')):
    data[key] = {f[:-5]: 'data:image/webp;base64,' + base64.b64encode(open(f'{folder}/{f}', 'rb').read()).decode() for f in sorted(os.listdir(folder))}
json.dump(data, open('assets/gifts.json', 'w'), ensure_ascii=False)
print('gifts', len(data['image']), 'symbols', len(data['symbol']))
