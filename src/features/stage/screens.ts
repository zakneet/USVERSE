/**
 * The screens that use the 3D engine, loaded together on demand. Import them
 * only through `lazy.tsx`: a second way in would move three.js into the code
 * every page downloads.
 */
export { HouseEditor } from '@/features/house/HouseEditor';
export { IslandScreen } from '@/features/island/IslandScreen';
