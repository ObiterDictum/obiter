import { describe, expect, it } from 'bun:test'
import {
  compilePlaybookRequestSchema,
  compilePlaybookResponseSchema,
  createPlaybookRequestSchema,
  createPlaybookRuleSchema,
  playbookDetailResponseSchema,
  playbookListResponseSchema,
  playbookRuleSchema,
  playbookSchema,
} from './index'

const sampleRule = {
  id: 'pbr_1',
  playbookId: 'pbk_1',
  clauseArea: 'Limitation of liability',
  position: 'Cap aggregate liability at 12 months fees',
  guidance:
    'Require a mutual aggregate cap equal to 12 months fees paid or payable. Do not waive uncapped liability for death or personal injury.',
  severity: 'standard' as const,
  sampleClause:
    'Total aggregate liability under this Agreement shall not exceed the Fees paid in the 12 months preceding the claim.',
  escalationOwner: null,
  sourceReference: '§ 4.2, Table 1',
}

const samplePlaybook = {
  id: 'pbk_1',
  organisationId: 'org_1',
  name: 'Commercial SaaS Negotiation Guide',
  description: 'Standard vendor and customer positions for UK B2B SaaS.',
  jurisdiction: 'England & Wales',
  sourceFilename: 'Commercial-SaaS-Playbook-2026.pdf',
  ruleCount: 1,
  createdAt: '2026-06-18T10:00:00.000Z',
  updatedAt: '2026-06-18T10:00:00.000Z',
}

describe('playbooks contracts', () => {
  it('parses valid playbook rules, list, detail, and compile responses', () => {
    expect(playbookRuleSchema.parse(sampleRule)).toEqual(sampleRule)
    expect(playbookSchema.parse(samplePlaybook)).toEqual(samplePlaybook)
    expect(
      playbookListResponseSchema.parse({ playbooks: [samplePlaybook] }),
    ).toEqual({ playbooks: [samplePlaybook] })
    expect(
      playbookDetailResponseSchema.parse({
        playbook: samplePlaybook,
        rules: [sampleRule],
      }),
    ).toEqual({ playbook: samplePlaybook, rules: [sampleRule] })
    expect(
      compilePlaybookResponseSchema.parse({
        playbook: samplePlaybook,
        rules: [sampleRule],
        rejectedLineCount: 2,
      }),
    ).toEqual({
      playbook: samplePlaybook,
      rules: [sampleRule],
      rejectedLineCount: 2,
    })
  })

  it('rejects playbook rules with empty or whitespace-only sourceReference', () => {
    expect(
      playbookRuleSchema.safeParse({ ...sampleRule, sourceReference: '' })
        .success,
    ).toBe(false)
    expect(
      playbookRuleSchema.safeParse({ ...sampleRule, sourceReference: '   \t' })
        .success,
    ).toBe(false)
    expect(
      createPlaybookRuleSchema.safeParse({
        clauseArea: 'Indemnities',
        position: 'No uncapped consequential loss indemnity',
        guidance:
          'Escalate to partner if counterparty demands uncapped IP indemnity.',
        severity: 'escalation',
        escalationOwner: 'Commercial Partner',
        sourceReference: '   ',
      }).success,
    ).toBe(false)
  })

  it('rejects unknown fields in strict schemas and empty rule lists on create', () => {
    expect(
      playbookRuleSchema.safeParse({ ...sampleRule, extra: 'nope' }).success,
    ).toBe(false)
    expect(
      createPlaybookRequestSchema.safeParse({
        name: 'Empty playbook',
        rules: [],
      }).success,
    ).toBe(false)
  })

  it('enforces compile request sourceText length boundaries', () => {
    expect(
      compilePlaybookRequestSchema.safeParse({
        name: 'NDA Guide',
        sourceFilename: 'nda-guide.docx',
        sourceText: 'Too short',
      }).success,
    ).toBe(false)

    const valid = compilePlaybookRequestSchema.parse({
      name: 'NDA Guide',
      jurisdiction: 'England & Wales',
      sourceFilename: 'nda-guide.docx',
      sourceText:
        '§ 2.1 Confidentiality term: Standard 3 years from disclosure; fallback 5 years.',
    })
    expect(valid.sourceFilename).toBe('nda-guide.docx')
  })
})
