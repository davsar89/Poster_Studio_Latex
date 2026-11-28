import { useDoc } from '../../store/doc';
import { SliderField } from '../ui/primitives';

export function TitleSizeField() {
  const titleSizePt = useDoc((s) => s.poster!.theme.titleSizePt);
  return (
    <SliderField
      label="Title font size"
      value={titleSizePt}
      min={30}
      max={140}
      step={1}
      suffix="pt"
      onChange={(size) => useDoc.getState().apply('Title size', (p) => (p.theme.titleSizePt = size), { group: 'title-size' })}
    />
  );
}
