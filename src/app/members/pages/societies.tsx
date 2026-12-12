import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {Grid} from '@astryxdesign/core/Grid';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Badge} from '@astryxdesign/core/Badge';
import {Text} from '@astryxdesign/core/Text';
import {upfrPolicy} from '../../quorum/navigation';
import {MemberPage} from '../ui';

const societies = [
  {
    name: 'UPFR',
    fullName: 'Uniunea Producătorilor de Fonograme din România',
    rights: 'Producători',
    collects: 'Drepturi conexe pentru fonograme și videograme folosite în radio, TV, internet și copie privată.',
    represents: 'Producătorii de înregistrări, membri și nemembri cu repertoriu declarat.',
    links: [
      {label: 'Site oficial', href: 'https://upfr.ro'},
      {label: 'Politica de repartizare 2026', href: upfrPolicy},
    ],
  },
  {
    name: 'UCMR-ADA',
    fullName: 'Uniunea Compozitorilor și Muzicologilor din România — Asociația pentru Drepturi de Autor',
    rights: 'Autori',
    collects: 'Drepturi de autor pentru interpretarea publică, radiodifuzare și reproducerea operelor muzicale.',
    represents: 'Compozitori, textieri și editori muzicali.',
    links: [{label: 'Site oficial', href: 'https://ucmr-ada.ro'}],
  },
  {
    name: 'CREDIDAM',
    fullName: 'Centrul Român pentru Administrarea Drepturilor Artiștilor Interpreți',
    rights: 'Interpreți',
    collects: 'Drepturi conexe pentru artiștii interpreți și executanți.',
    represents: 'Muzicieni, soliști vocali și alți interpreți.',
    links: [{label: 'Site oficial', href: 'https://credidam.ro'}],
  },
];

export default function SocietiesPage() {
  return (
    <MemberPage
      eyebrow="Societăți de gestiune colectivă"
      title="Cine colectează drepturile tale și ce decide fiecare."
      description="Trei societăți, trei tipuri de drepturi. Aici găsești documentele oficiale, fără să le traducem noi în altă lege.">
      <Grid columns={{minWidth: 300, max: 3, repeat: 'fit'}} gap={5} align="start">
        {societies.map(society => (
          <Card key={society.name} padding={6}>
            <VStack gap={3} hAlign="start">
              <HStack gap={2} vAlign="center" hAlign="between" width="100%">
                <Text size="lg" weight="semibold">{society.name}</Text>
                <Badge label={society.rights} variant="neutral" />
              </HStack>
              <Text color="secondary" type="label">{society.fullName}</Text>
              <VStack gap={1} hAlign="start">
                <Text type="label" color="secondary">Ce colectează</Text>
                <Text as="p">{society.collects}</Text>
              </VStack>
              <VStack gap={1} hAlign="start">
                <Text type="label" color="secondary">Pe cine reprezintă</Text>
                <Text as="p">{society.represents}</Text>
              </VStack>
              <HStack gap={2} wrap="wrap">
                {society.links.map(link => (
                  <Button
                    key={link.href}
                    label={link.label}
                    size="sm"
                    href={link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                  />
                ))}
              </HStack>
            </VStack>
          </Card>
        ))}
      </Grid>

      <Card padding={6} variant="muted">
        <VStack gap={2} hAlign="start">
          <Text type="label" color="accent">De ce contează</Text>
          <Text as="p">
            Fiecare societate are propriul statut, propriile reguli de vot și propriul calendar.
            Înainte să mergi la o adunare, verifică ce documente trebuie să ai la tine și cum poți fi reprezentat.
          </Text>
        </VStack>
      </Card>
    </MemberPage>
  );
}
