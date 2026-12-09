import type {
  AgentDiagramBlock,
  AgentDiagramEdge,
  AgentDiagramNode,
} from '@obiter/contracts'

export interface PositionedNode {
  readonly node: AgentDiagramNode
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

export interface MergedConnector {
  readonly id: string
  readonly to: string
  readonly label: string
  readonly notes: readonly string[]
  readonly evidenceIds: readonly string[]
}

export function truncateDiagramText(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

export function mergeConnectors(
  edges: readonly AgentDiagramEdge[],
): MergedConnector[] {
  const byTarget = new Map<string, AgentDiagramEdge[]>()
  for (const edge of edges) {
    const list = byTarget.get(edge.to)
    if (list) list.push(edge)
    else byTarget.set(edge.to, [edge])
  }
  const merged: MergedConnector[] = []
  for (const [to, group] of byTarget) {
    const first = group[0]
    if (!first) continue
    const labels = [...new Set(group.map((edge) => edge.label))]
    const notes = [
      ...new Set(
        group
          .map((edge) => edge.note?.trim() ?? '')
          .filter((note) => note.length > 0),
      ),
    ]
    const evidenceIds = [...new Set(group.flatMap((edge) => edge.evidenceIds))]
    merged.push({
      id: first.id,
      to,
      label: labels.join(' · '),
      notes,
      evidenceIds,
    })
  }
  return merged
}

export function layoutDiagram(
  block: AgentDiagramBlock,
  groupFilter: string | null,
  fullHeight: boolean,
) {
  const incomingCounts = new Map<string, number>()
  for (const edge of block.edges) {
    incomingCounts.set(edge.to, (incomingCounts.get(edge.to) ?? 0) + 1)
  }
  const rootNode =
    block.nodes.find((node) => (incomingCounts.get(node.id) ?? 0) === 0) ??
    block.nodes[0]
  if (!rootNode) return null
  const otherNodes = block.nodes.filter(
    (node) =>
      node.id !== rootNode.id &&
      (groupFilter === null || node.group === groupFilter),
  )
  const rowH = fullHeight
    ? otherNodes.length > 10
      ? 48
      : 54
    : otherNodes.length > 9
      ? 38
      : 44
  const rowGap = fullHeight ? 10 : otherNodes.length > 9 ? 6 : 8
  const totalH =
    otherNodes.length * rowH + Math.max(0, otherNodes.length - 1) * rowGap
  const minViewH = fullHeight ? 560 : 420
  const viewH = Math.max(minViewH, totalH + 64)
  const viewW = fullHeight ? 860 : 580
  const busX = fullHeight ? 296 : 224
  const startY = Math.max(24, (viewH - totalH) / 2)

  const rootW = fullHeight ? 256 : 184
  const rootH = fullHeight ? 88 : 72
  const root: PositionedNode = {
    node: rootNode,
    x: 20,
    y: Math.max(28, startY + totalH / 2 - rootH / 2),
    w: rootW,
    h: rootH,
  }
  const targetX = fullHeight ? 436 : 300
  const targetW = fullHeight ? 404 : 248
  const targets: PositionedNode[] = otherNodes.map((node, index) => ({
    node,
    x: targetX,
    y: startY + index * (rowH + rowGap),
    w: targetW,
    h: rowH,
  }))
  const byId = new Map<string, PositionedNode>([
    [root.node.id, root],
    ...targets.map((item) => [item.node.id, item] as const),
  ])
  const visibleEdges = block.edges.filter(
    (edge) => byId.has(edge.from) && byId.has(edge.to),
  )
  return { root, targets, visibleEdges, byId, viewW, viewH, busX }
}
