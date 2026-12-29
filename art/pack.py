"""How every picture is stored: AVIF, with colour at full size, because red and green often carry directions."""


def store(im, folder, name, quality):
    im.save(f'{folder}/{name}.avif', quality=quality, subsampling='4:4:4', speed=4)
    return im
