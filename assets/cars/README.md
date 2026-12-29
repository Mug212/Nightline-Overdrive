# Detailed player cars

A file called `<car id>.glb` here takes the place of the shape built in code. The ids are `coupe`, `zip`, `mini`, `drift`, `midsuv`, `ladder`, `track` and `hyper`. No code has to change. Without a file, or with one the game cannot use, the car keeps its old shape and the reason is in the error log. Low quality always uses the old shape.

`coupe.glb` is our own work: `npm run art car`.

## Limits

- 100,000 triangles for the whole car: `shell` + `glass` + 4 × (`tyre` + the heaviest rim). Above that the file is refused.
- Pictures up to 2048 × 2048. Above that the file is refused.

## Axes and size

Metres. x is right, y is up, the nose points to -z, the road is y = 0 and the middle of the car is x = z = 0. Length, width, wheelbase, track and wheel size have to match the car in `src/config/vehicles.ts`, because the game hits what is written there.

## Nodes

| Name | Holds |
|---|---|
| `shell` | the body without glass and wheels, with the brake calipers |
| `glass` | all windows, with texture coordinates |
| `tyre` | one tyre at the origin, axle along x, outside to +x |
| `rim_twin5`, `rim_mesh10`, `rim_black7`, `rim_gold6`, `rim_white3` | the rims from the garage, at the origin like the tyre. One is enough: it then stands in for the others |
| `rim_blur` | optional: what a rim looks like at speed |
| `plate` | optional: an empty where the number plate hangs. The game writes on it |

## Materials

The game goes by the names and brings its own shine: `Paint` (takes the colour and finish from the garage), `Trim` (matt black), `Gloss`, `Lens`, `Head`, `Tail`, `Left` and `Right` (indicators), `Alloy`, `Caliper`, `Glass`, `Tyre`, `Rim` (takes the colour of the rim). Any other name counts as `Gloss`.

Base colour and vertex colour are multiplied. Pictures are read for `Glass` and `Tyre` only: base colour, normal (tyre), and occlusion-roughness-metal, where the red of the glass says how much can be seen through it. Faces are drawn from the front only. Meshopt compression and WebP work, Draco does not.
