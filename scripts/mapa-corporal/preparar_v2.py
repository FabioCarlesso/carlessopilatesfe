"""Prepara os desenhos v2 do mapa corporal (issue #313) a partir das imagens recebidas.

Uso: python3 scripts/mapa-corporal/preparar_v2.py <pasta-das-imagens> <pasta-de-saida>

As imagens de entrada (corpos-frente, corpos-costas, corpos-direita e corpos-esquerdo,
de 28/11/2026) têm fundo branco e o nome da vista escrito no topo. O script:

1. corta o rótulo do topo (a legenda vem do componente);
2. torna transparente o fundo branco ligado às bordas (flood fill), com borda suave;
3. descarta ciscos soltos no fundo, mantendo o corpo (maior componente);
4. recorta com 6 px de margem e salva em PNG com paleta de 256 cores.

As dimensões resultantes são as declaradas em `VERSOES_DESENHO` (`src/app/core/models/ponto-dor.ts`).
Requer Pillow.
"""
import glob
import sys
from collections import deque
from PIL import Image
src, out = sys.argv[1], sys.argv[2]
corte = {'frente': 20, 'costas': 20, 'direita': 30, 'esquerdo': 30}
nomes = {'frente': 'frente', 'costas': 'costas', 'direita': 'lateral-direita', 'esquerdo': 'lateral-esquerda'}
LIM = 244
for n, top in corte.items():
    im = Image.open(glob.glob(f'{src}/corpos-{n}*.png')[0]).convert('RGB')
    im = im.crop((0, top, im.width, im.height))
    w, h = im.size
    px = im.load()
    def fundo(p):
        return min(p) >= LIM and max(p) - min(p) <= 8
    vis = [[False]*w for _ in range(h)]
    q = deque()
    for x in range(w):
        for y in (0, h-1):
            q.append((x, y))
    for y in range(h):
        for x in (0, w-1):
            q.append((x, y))
    while q:
        x, y = q.popleft()
        if vis[y][x] or not fundo(px[x, y]):
            continue
        vis[y][x] = True
        for dx, dy in ((1,0),(-1,0),(0,1),(0,-1)):
            nx, ny = x+dx, y+dy
            if 0 <= nx < w and 0 <= ny < h and not vis[ny][nx]:
                q.append((nx, ny))
    # só o maior componente opaco (o corpo): ciscos soltos no fundo viram transparentes
    comp = [[-1]*w for _ in range(h)]
    tamanhos = []
    for y0 in range(h):
        for x0 in range(w):
            if vis[y0][x0] or comp[y0][x0] >= 0:
                continue
            idc = len(tamanhos); cnt = 0; st = [(x0, y0)]; comp[y0][x0] = idc
            while st:
                x, y = st.pop(); cnt += 1
                for dx, dy in ((1,0),(-1,0),(0,1),(0,-1)):
                    nx, ny = x+dx, y+dy
                    if 0 <= nx < w and 0 <= ny < h and not vis[ny][nx] and comp[ny][nx] < 0:
                        comp[ny][nx] = idc; st.append((nx, ny))
            tamanhos.append(cnt)
    maior = tamanhos.index(max(tamanhos))
    for y in range(h):
        for x in range(w):
            if not vis[y][x] and comp[y][x] != maior and tamanhos[comp[y][x]] < 200:
                vis[y][x] = True
    rgba = im.convert('RGBA')
    pa = rgba.load()
    for y in range(h):
        for x in range(w):
            if vis[y][x]:
                pa[x, y] = (255, 255, 255, 0)
            else:
                # borda suave: pixel claro colado no fundo ganha alfa parcial
                viz = sum(1 for dx, dy in ((1,0),(-1,0),(0,1),(0,-1)) if 0 <= x+dx < w and 0 <= y+dy < h and vis[y+dy][x+dx])
                if viz:
                    r, g, b = px[x, y]
                    clareza = min(r, g, b)
                    a = max(0, min(255, int((255 - clareza) / (255 - 200) * 255))) if clareza > 200 else 255
                    pa[x, y] = (r, g, b, max(a, 90))
    bbox = rgba.getchannel('A').getbbox()
    pad = 6
    l, t, r, b = bbox
    rgba = rgba.crop((max(0, l-pad), max(0, t-pad), min(w, r+pad), min(h, b+pad)))
    q8 = rgba.quantize(colors=256, method=2)
    q8.save(f'{out}/{nomes[n]}.png', optimize=True)
    print(nomes[n], rgba.size)
