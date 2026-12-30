/**
 * The screens that use the 3D engine, loaded together on demand. Import them
 * only through `lazy.tsx`: a second way in would move three.js into the code
 * every page downloads.
 */
export { AvatarStand } from '@/features/world/AvatarStand';
export { HouseEditor } from '@/features/house/HouseEditor';
export { StartSheet } from '@/features/world/ui/StartSheet';
export { WorldBackdrop } from '@/features/world/WorldBackdrop';
export { WorldScreen } from '@/features/world/WorldScreen';
