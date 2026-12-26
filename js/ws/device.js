// Is this a phone? For what a phone can't afford to hold (H36, 26 Dec), not for how things are laid out: a phone turned on its
// side is wider than the 720 px where the layout changes, and has no more memory. So: a touch screen whose short side is 720 px
// or less. Asked each time, never kept.
export const onPhone = () => matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) <= 720;
