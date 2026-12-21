import { type ReactNode } from "react";
import {
  DndContext,
  PointerSensor,
  KeyboardSensor,
  closestCenter,
  useSensors,
  useSensor,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";
type Idea = { id: string; title: string; status: string };

type ListProps = {
  items: Idea[];
  enabled: boolean;
  onMove: (id: string, anchor: string) => void;
  children: ReactNode;
};
export function Reorderable({ items, enabled, onMove, children }: ListProps) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  if (!enabled) return children;
  const title = (id: string | number) => items.find((i) => i.id === id)?.title;
  const position = (id: string | number) =>
    items.findIndex((i) => i.id === id) + 1;
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      accessibility={{
        announcements: {
          onDragStart: ({ active }) =>
            "Picked up " +
            title(active.id) +
            ", position " +
            position(active.id) +
            " of " +
            items.length,
          onDragOver: ({ over }) =>
            over
              ? "Position " + position(over.id) + " of " + items.length
              : undefined,
          onDragEnd: ({ active, over }) =>
            over
              ? title(active.id) + " moved to position " + position(over.id)
              : "Move cancelled",
          onDragCancel: () => "Move cancelled",
        },
      }}
      onDragEnd={({ active, over }) => {
        if (over && active.id !== over.id)
          onMove(String(active.id), String(over.id));
      }}
    >
      <SortableContext items={items} strategy={verticalListSortingStrategy}>
        {children}
      </SortableContext>
    </DndContext>
  );
}

type RowProps = {
  item: Idea;
  active: boolean;
  children: ReactNode;
  enabled: boolean;
};
export function LibraryEntry({ item, active, children, enabled }: RowProps) {
  const className = active ? "entry active" : "entry";
  if (!enabled) return <div className={className}>{children}</div>;
  return (
    <Draggable item={item} className={className}>
      {children}
    </Draggable>
  );
}

function Draggable({
  item,
  className,
  children,
}: {
  item: Idea;
  className: string;
  children: ReactNode;
}) {
  const {
    attributes,
    listeners,
    setActivatorNodeRef,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item.id });
  return (
    <div
      ref={setNodeRef}
      className={className + " sortable-entry" + (isDragging ? " moving" : "")}
      style={{
        transform: CSS.Translate.toString(transform && { ...transform, x: 0 }),
        transition,
      }}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        className="grip"
        data-drag-handle
        {...attributes}
        {...listeners}
        aria-label={"Reorder " + item.title + " · " + item.status}
        title="Drag to reorder, or press Space, use arrow keys and press Space again"
      >
        <GripVertical />
      </button>
      {children}
    </div>
  );
}
