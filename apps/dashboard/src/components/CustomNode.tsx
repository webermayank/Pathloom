import { Handle, Position, type NodeProps } from '@xyflow/react';
import {
  Box,
  Braces,
  Code2,
  FileCode2,
  FunctionSquare,
  ListTree,
  Shapes,
  Variable,
  Wrench,
} from 'lucide-react';
import type { JSX } from 'react';
import type { PathloomFlowNode } from '../graph/transform.js';

interface KindStyle {
  readonly label: string;
  readonly shortLabel: string;
  readonly color: string;
  readonly icon: typeof FileCode2;
}

export const NODE_KIND_STYLES: Readonly<Record<string, KindStyle>> = {
  file: {
    label: 'File',
    shortLabel: 'file',
    color: '#7C9CBF',
    icon: FileCode2,
  },
  function: {
    label: 'Function',
    shortLabel: 'fn',
    color: '#8DB38B',
    icon: FunctionSquare,
  },
  arrow_function: {
    label: 'Arrow Function',
    shortLabel: 'fn',
    color: '#8DB38B',
    icon: FunctionSquare,
  },
  method: {
    label: 'Method',
    shortLabel: 'method',
    color: '#A896B8',
    icon: Wrench,
  },
  constructor: {
    label: 'Constructor',
    shortLabel: 'ctor',
    color: '#A896B8',
    icon: Wrench,
  },
  class: {
    label: 'Class',
    shortLabel: 'class',
    color: '#C9A66B',
    icon: Box,
  },
  interface: {
    label: 'Interface',
    shortLabel: 'iface',
    color: '#8A94A6',
    icon: Shapes,
  },
  type_alias: {
    label: 'Type Alias',
    shortLabel: 'type',
    color: '#B98A7A',
    icon: Braces,
  },
  enum: {
    label: 'Enum',
    shortLabel: 'enum',
    color: '#C98C7C',
    icon: ListTree,
  },
  variable: {
    label: 'Variable',
    shortLabel: 'var',
    color: '#9AA1AB',
    icon: Variable,
  },
  property: {
    label: 'Property',
    shortLabel: 'prop',
    color: '#9AA1AB',
    icon: Code2,
  },
};

const DEFAULT_STYLE: KindStyle = NODE_KIND_STYLES['variable']!;

export function CustomNode({ data }: NodeProps<PathloomFlowNode>): JSX.Element {
  const {
    summary,
    isSelected,
    isNeighbor,
    isDimmed,
    isPulsing,
    density,
    incomingCount,
    outgoingCount,
  } = data;
  const style = NODE_KIND_STYLES[summary.kind] ?? DEFAULT_STYLE;
  const Icon = style.icon;
  const isCompact = density === 'compact';

  const shortDir = summary.filePath.includes('/')
    ? summary.filePath.slice(0, summary.filePath.lastIndexOf('/'))
    : summary.filePath;
  const contextText =
    summary.type === 'file'
      ? shortDir
      : `${summary.filePath.split('/').pop() ?? summary.filePath}:${summary.startLine ?? 1}`;

  const tooltip = [
    `${style.label}: ${summary.name}`,
    summary.filePath + (summary.startLine ? `:${summary.startLine}` : ''),
    `Incoming: ${incomingCount} · Outgoing: ${outgoingCount}`,
  ].join('\n');

  return (
    <div
      title={tooltip}
      className={[
        'group relative select-none overflow-hidden rounded-lg border bg-[#2C3036] transition-[opacity,border-color,box-shadow] duration-150',
        isCompact ? 'w-[228px] min-w-[216px] px-3 py-2' : 'w-[256px] min-w-[240px] px-3.5 py-2.5',
        isSelected
          ? 'border-[#5FB3A1] ring-1 ring-[#5FB3A1]/60'
          : isNeighbor
            ? 'border-[#525965]'
            : 'border-[#3A3F47] hover:border-[#525965]',
        isDimmed ? 'opacity-25' : 'opacity-100',
        isPulsing ? 'pathloom-pulse-once' : '',
      ].join(' ')}
    >
      <span
        className="absolute bottom-0 left-0 top-0 w-[3px]"
        style={{ backgroundColor: isSelected ? '#5FB3A1' : style.color }}
      />

      <Handle
        type="target"
        position={Position.Left}
        className="!h-2 !w-2 !border !border-[#25282D] !bg-[#6E7582]"
      />

      <div className="flex items-center gap-2 pl-1">
        <Icon
          className={isCompact ? 'h-4 w-4 shrink-0' : 'h-[18px] w-[18px] shrink-0'}
          style={{ color: style.color }}
          aria-label={style.label}
        />
        <span
          className={[
            'min-w-0 flex-1 truncate font-semibold leading-snug text-[#E6E8EB]',
            isCompact ? 'text-[13px]' : 'text-[14px]',
          ].join(' ')}
        >
          {summary.name}
        </span>
        {summary.type !== 'file' && (
          <span
            className="shrink-0 font-mono text-[10px] font-medium"
            style={{ color: style.color }}
          >
            {style.shortLabel}
          </span>
        )}
      </div>

      <div
        className={[
          'truncate pl-7 font-mono leading-snug text-[#9AA1AB]',
          isCompact ? 'mt-0.5 text-[11px]' : 'mt-1 text-[12px]',
        ].join(' ')}
      >
        {contextText}
      </div>

      <Handle
        type="source"
        position={Position.Right}
        className="!h-2 !w-2 !border !border-[#25282D] !bg-[#6E7582]"
      />
    </div>
  );
}
