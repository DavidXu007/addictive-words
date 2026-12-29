# 把整个游戏打包成单个 HTML：CSS + 词库 + 逻辑全部内联。
# 运行：python build_single.py
# 产出：上头单词.html —— 拷到任何地方、手机浏览器、发给别人，双击即玩。
import os

BASE = os.path.dirname(os.path.abspath(__file__))
def read(p):
    with open(os.path.join(BASE, p), encoding='utf-8') as f:
        return f.read()

html = read('index.html')
css  = read('style.css')
packs = read('data/packs.js')
game = read('game.js')

# 内联样式
html = html.replace('<link rel="stylesheet" href="style.css">',
                    '<style>\n' + css + '\n</style>')
# 内联词库与逻辑（保持顺序：词库先于逻辑）
html = html.replace('<script src="data/packs.js"></script>',
                    '<script>\n' + packs + '\n</script>')
html = html.replace('<script src="game.js"></script>',
                    '<script>\n' + game + '\n</script>')

assert 'href="style.css"' not in html and 'src="game.js"' not in html, '内联未完成'
assert '</script' not in css and '</script' not in packs and '</script' not in game, '存在脚本闭合冲突'

out = os.path.join(BASE, '上头单词.html')
with open(out, 'w', encoding='utf-8') as f:
    f.write(html)
print('生成:', out)
print('大小: %.2f MB' % (os.path.getsize(out) / 1024 / 1024))
