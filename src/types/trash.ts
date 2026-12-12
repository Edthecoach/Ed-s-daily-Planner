export type TrashItemType = 'task' | 'project' | 'note';

export interface TrashItem {
  id: string;
  ownerId: string;
  itemType: TrashItemType;
  originalId: string;
  title: string;
  areaId: string | null;
  payloadJson: string;
  deletedAt: Date | null;
  expiresAt: Date | null;
}
