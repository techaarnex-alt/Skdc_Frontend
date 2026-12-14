const dragType = 'application/x-catalogue-parameter-index';

export function reorderParameters(parameters, from, to) {
  if (!Number.isInteger(from) || from < 0 || from >= parameters.length ||
      to < 0 || to >= parameters.length || from === to) return parameters;
  const reordered = [...parameters];
  const [moved] = reordered.splice(from, 1);
  reordered.splice(to, 0, moved);
  return reordered.map((parameter, index) => ({ ...parameter, order: index + 1 }));
}

export const parameterDragHandle = (index, disabled) => ({
  className: 'parameter-drag-handle',
  draggable: !disabled,
  title: 'Drag to reorder',
  onDragStart(event) {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData(dragType, String(index));
  },
});

export const parameterDropHandlers = (index, move, disabled) => ({
  onDragOver(event) {
    if (disabled || !event.dataTransfer.types.includes(dragType)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  },
  onDrop(event) {
    const from = event.dataTransfer.getData(dragType);
    if (disabled || !from) return;
    event.preventDefault();
    move(Number(from), index);
  },
});
