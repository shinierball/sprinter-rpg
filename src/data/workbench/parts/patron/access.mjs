/**
 * src/data/workbench/parts/patron/access.mjs
 * The patron's access parts (group `access`), one per tag of `PATRON_ACCESS_TAGS` (a short closed list the system defines, so a part each).
 * A part adds its tag to `tags`; any one of them meets the audition's access criterion (`patronCriteria`), a second adds nothing to the
 * criterion and is kept. Each is found at `system.tags.<index of its tag>`, the path of its own describer line ("Gets a Bard into: ...").
 */
import { PATRON_ACCESS_TAGS } from '../../../tag-vocabulary.mjs';
import { registerWorkbenchPart } from '../../registry.mjs';
import { removeRowAt } from '../stat-rows.mjs';

const ONE_FIELD = 'COG.Workbench.Note.OneField';

/** The lang name of each access tag's part (`COG.Workbench.Patron.Part.<name>`), and the word it gives the suggested name. */
const ACCESS_PARTS = Object.freeze({
  'access.club.champions': { name: 'ChampionsClub', word: 'Clubhouse' },
  'access.club.outlaws': { name: 'OutlawsClub', word: 'Clubhouse' },
  'access.club.all_memberships': { name: 'AllMemberships', word: 'Clubhouse' },
  'access.guild.outreach': { name: 'GuildOutreach', word: 'Guildhall' },
  'access.agency.outreach_pr': { name: 'OutreachAgent', word: 'Agency' }
});

const tagsOf = (system) => (Array.isArray(system?.tags) ? system.tags : []);

for (const tag of PATRON_ACCESS_TAGS) {
  const { name, word } = ACCESS_PARTS[tag];
  registerWorkbenchPart({
    id: tag,
    group: 'access',
    createTypes: ['patron'],
    slot: 'tag',
    labelKey: `COG.Workbench.Patron.Part.${name}.Label`,
    hintKey: `COG.Workbench.Patron.Part.${name}.Hint`,
    mark: { kind: 'tag', colour: 'gold' },
    nameWordKey: `COG.Workbench.Patron.NameWord.${word}`,
    add: (system) => (tagsOf(system).includes(tag) ? {} : { 'system.tags': [...tagsOf(system), tag] }),
    addNote: (system) => (tagsOf(system).includes(tag) ? ONE_FIELD : ''),
    find: (system) => tagsOf(system).flatMap((held, index) => (held === tag ? [{ path: `system.tags.${index}` }] : [])),
    remove: removeRowAt
  });
}
