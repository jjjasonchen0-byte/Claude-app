# Makes a street photo four times as wide and tall: python3 -I tools/hd.py <models folder> <photo> <out.png>
# Real-ESRGAN (BSD 3-Clause) redraws the detail a small or squeezed photo has lost; it is a good guess at the stone, not a record of it, so signs and faces need a look.
# Needs: pip install ncnn, and models/ from https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/realesrgan-ncnn-vulkan-20220424-ubuntu.zip. No graphics card: about a second per 1500 pixels.
import sys, time
import ncnn, numpy as np
from PIL import Image
TILE, EDGE = 120, 10                         # in small squares, each with a border that is thrown away, so no seams

def main(models, src, out):
    net = ncnn.Net(); net.opt.use_vulkan_compute = False; assert net.load_param(f'{models}/realesrgan-x4plus.param') == 0 and net.load_model(f'{models}/realesrgan-x4plus.bin') == 0
    im = np.asarray(Image.open(src).convert('RGB'), 'float32') / 255; h, w, _ = im.shape; big = np.zeros((h * 4, w * 4, 3), 'float32'); t0 = time.time(); a = np.pad(im, ((EDGE, EDGE), (EDGE, EDGE), (0, 0)), 'reflect')
    for y in range(0, h, TILE):
        for x in range(0, w, TILE):
            # ncnn borrows the memory of `tile`, so it needs a name until the answer is out
            th, tw = min(TILE, h - y), min(TILE, w - x); ex = net.create_extractor(); tile = np.ascontiguousarray(a[y:y + th + 2 * EDGE, x:x + tw + 2 * EDGE].transpose(2, 0, 1)); ex.input('data', ncnn.Mat(tile)); bad, o = ex.extract('output'); assert bad == 0
            big[y * 4:(y + th) * 4, x * 4:(x + tw) * 4] = np.array(o).transpose(1, 2, 0)[EDGE * 4:(EDGE + th) * 4, EDGE * 4:(EDGE + tw) * 4]
        print(f'{y + th}/{h} rows, {time.time() - t0:.0f} s', flush=True)
    Image.fromarray((big.clip(0, 1) * 255 + .5).astype('uint8')).save(out)

if __name__ == '__main__': main(*sys.argv[1:4])
