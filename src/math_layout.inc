/* Function layer origin -> popup; tile coordinates below are popup-local.
 * Each rectangle includes the top/left pixel and excludes the bottom/right. */
.equ POPUP_DX,      450
.equ POPUP_DY,      182
.equ POPUP_W,       395
.equ POPUP_H,       148
.equ TILE_X,         92
.equ TILE_Y,         21
.equ TILE_W,        282
.equ TILE_H,         28
.equ TILE_LOWER_Y,   50
.equ TILE_LEFT_W,   141
.equ TILE_RIGHT_X,  TILE_X + TILE_LEFT_W + 1
.equ TILE_LOWER_H,   29
.equ DISPLAY_Y,     101
.equ DISPLAY_H,      28

/* Native button rectangles use exclusive bounds for the Math controls. */
.equ CONTROL_Y0,     181
.equ CONTROL_Y1,     241
.equ TOGGLE_X0,      292
.equ TOGGLE_X1,      372
.equ ARROW_X0,       380
.equ ARROW_X1,       432
