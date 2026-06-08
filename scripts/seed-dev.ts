/**
 * Seed a fresh dev database with a rich, fully-populated demo workspace:
 * leads with AI analysis, buying signals, contacts, brainstorm history,
 * cadences with executions, a pipeline with deals, and detected signals.
 *
 * Usage:
 *   npm run seed:dev
 *
 * The seed targets whatever DATABASE_URL points to. For a safe local demo,
 * run it against the docker Postgres rather than a production database:
 *   docker compose up -d
 *   DATABASE_URL="postgresql://postgres:postgres@localhost:5432/salesiq" npm run seed:dev
 *
 * Login account:
 *   - By default the seed creates a Supabase Auth user demo@salesiq.local
 *     (needs NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY in env).
 *   - To reuse an existing account instead, pass SEED_OWNER_EMAIL — the seed
 *     then links the demo workspace to that email and skips auth creation.
 *     Log in with that account's normal credentials.
 *
 * Idempotent-ish: aborts if the owner user already exists. To reset:
 *   npx prisma db push --force-reset && npm run seed:dev
 */
import { config as loadEnv } from 'dotenv'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@prisma/client'
import { createClient } from '@supabase/supabase-js'

loadEnv({ path: '.env.local' })
loadEnv({ path: '.env' })

const OWNER_EMAIL = process.env.SEED_OWNER_EMAIL || 'demo@salesiq.local'
const OWNER_PASSWORD = process.env.SEED_OWNER_PASSWORD || 'SalesIQdemo2026!'
const USING_EXISTING_ACCOUNT = Boolean(process.env.SEED_OWNER_EMAIL)
const DEMO_WORKSPACE = 'Demo workspace'

function getPrisma(): PrismaClient {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL not set')
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) })
}

function daysAgo(n: number): Date {
  return new Date(Date.now() - n * 24 * 60 * 60 * 1000)
}
function daysFromNow(n: number): Date {
  return new Date(Date.now() + n * 24 * 60 * 60 * 1000)
}

async function createAuthUser() {
  if (USING_EXISTING_ACCOUNT) {
    console.log(`→ Linking demo workspace to existing account: ${OWNER_EMAIL}`)
    console.log('  (log in with that account — no Supabase user created)')
    return
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceKey) {
    console.warn('⚠ NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing —')
    console.warn(`  skipping auth user. Create ${OWNER_EMAIL} manually to log in.`)
    return
  }
  const supabase = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { error } = await supabase.auth.admin.createUser({
    email: OWNER_EMAIL,
    password: OWNER_PASSWORD,
    email_confirm: true,
  })
  if (error && !/already.*registered|exists/i.test(error.message)) {
    console.warn(`⚠ Could not create auth user: ${error.message}`)
    console.warn(`  Create ${OWNER_EMAIL} manually in the Supabase dashboard.`)
    return
  }
  console.log(`✓ Auth user ready: ${OWNER_EMAIL} / ${OWNER_PASSWORD}`)
}

async function main() {
  const prisma = getPrisma()

  const existing = await prisma.user.findUnique({ where: { email: OWNER_EMAIL } })
  if (existing) {
    console.log(`Owner user ${OWNER_EMAIL} already exists — seed aborted.`)
    console.log('To reset: npx prisma db push --force-reset && npm run seed:dev')
    await prisma.$disconnect()
    return
  }

  // ── Workspace + owner + profile ──────────────────────────────────────────
  const workspace = await prisma.workspace.create({
    data: { name: DEMO_WORKSPACE, max_users: 5, locale: 'fr' },
  })
  const user = await prisma.user.create({
    data: {
      workspace_id: workspace.id,
      email: OWNER_EMAIL,
      full_name: 'Demo User',
      role: 'admin',
    },
  })
  await prisma.workspaceProfile.create({
    data: {
      workspace_id: workspace.id,
      company_name: 'Acme Consulting',
      website: 'https://acme-consulting.example',
      description: 'We help B2B sales teams find better prospects faster.',
      value_prop: '3× pipeline velocity through AI-driven discovery and cadences.',
      target_icp: 'Mid-market B2B companies (50-500 employees) in France & Switzerland.',
      tone: 'professional and warm',
      default_language: 'FR',
    },
  })
  console.log('✓ Workspace + owner + profile')

  await createAuthUser()

  // ── Pipeline stages ──────────────────────────────────────────────────────
  const stageDefs = [
    { name: 'Prospect', order: 1, color: '#6366f1', probability: 10 },
    { name: 'Opportunité', order: 2, color: '#3b82f6', probability: 20 },
    { name: 'Qualification & Démo', order: 3, color: '#f59e0b', probability: 40 },
    { name: 'Proposition', order: 4, color: '#f97316', probability: 50 },
    { name: 'Négociation', order: 5, color: '#8b5cf6', probability: 80 },
    { name: 'Gagné', order: 6, color: '#10b981', probability: 100 },
  ]
  const stages = await Promise.all(
    stageDefs.map((s) =>
      prisma.pipelineStage.create({ data: { ...s, workspace_id: workspace.id } }),
    ),
  )
  console.log(`✓ ${stages.length} pipeline stages`)

  // ── Leads (8 fictional companies with full AI analysis) ──────────────────
  const leadDefs = [
    {
      company_name: 'Helios Robotics',
      domain: 'helios-robotics.example',
      industry: 'Industrie & Manufacturing',
      country: 'France',
      employee_count: 180,
      icp_score: 85,
      timing_score: 78,
      ai_summary:
        'Constructeur de robotique industrielle mid-market en pleine expansion européenne. ' +
        'Vient de lever une Série B de 24 M€ pour accélérer son déploiement commercial.',
      ai_reason:
        'Série B récente + 3 postes commerciaux ouverts à Lyon — fenêtre d’achat idéale ' +
        'pour des outils d’aide à la vente.',
      target_persona: 'Head of Sales',
      suggested_approach:
        'Angle ROI : montrer comment scaler une équipe commerciale sans recruter à l’aveugle.',
      follow_up_urgency: 'high',
    },
    {
      company_name: 'NimbusLogic',
      domain: 'nimbuslogic.example',
      industry: 'Logiciels & SaaS',
      country: 'Suisse',
      employee_count: 80,
      icp_score: 78,
      timing_score: 65,
      ai_summary:
        'Éditeur SaaS B2B spécialisé dans la logistique, ~80 employés, Série A bouclée il y a 8 mois.',
      ai_reason: 'A publié 3 offres de sales-engineer la semaine dernière — équipe en croissance.',
      target_persona: 'VP Sales',
      suggested_approach: 'Insister sur la rapidité de mise en place et l’intégration CRM.',
      follow_up_urgency: 'medium',
    },
    {
      company_name: 'Atlas Bio',
      domain: 'atlas-bio.example',
      industry: 'Santé & Medtech',
      country: 'France',
      employee_count: 45,
      icp_score: 72,
      timing_score: 70,
      ai_summary:
        'Startup de dispositifs médicaux à Grenoble, pré-revenu, soutenue par un fonds deeptech.',
      ai_reason:
        'A remporté un appel d’offres hospitalier le mois dernier — passage à l’échelle commercial.',
      target_persona: 'COO',
      suggested_approach: 'Approche conseil : structurer leur première équipe commerciale.',
      follow_up_urgency: 'medium',
    },
    {
      company_name: 'Verdant Energy',
      domain: 'verdant-energy.example',
      industry: 'Énergie & Environnement',
      country: 'Belgique',
      employee_count: 120,
      icp_score: 68,
      timing_score: 60,
      ai_summary: 'Opérateur d’installations solaires actif dans tout le Benelux.',
      ai_reason: 'Nouveau CTO arrivé il y a 3 semaines — refonte probable de la stack outils.',
      target_persona: 'Sales Director',
      suggested_approach: 'Profiter de la fenêtre du nouveau CTO pour proposer un audit outils.',
      follow_up_urgency: 'low',
    },
    {
      company_name: 'Quartz Finance',
      domain: 'quartz-finance.example',
      industry: 'Fintech & Services financiers',
      country: 'Suisse',
      employee_count: 60,
      icp_score: 90,
      timing_score: 88,
      ai_summary: 'Plateforme boutique de gestion de patrimoine à Genève, croissance rapide.',
      ai_reason: 'Citée dans la HandelsZeitung comme fintech à plus forte croissance 2026.',
      target_persona: 'Chief Revenue Officer',
      suggested_approach: 'Cible premium : insister sur la personnalisation et la conformité.',
      follow_up_urgency: 'high',
    },
    {
      company_name: 'Orbit Mobility',
      domain: 'orbit-mobility.example',
      industry: 'Transport & Mobilité',
      country: 'France',
      employee_count: 95,
      icp_score: 81,
      timing_score: 74,
      ai_summary:
        'Éditeur de logiciels de gestion de flotte pour les collectivités et les transporteurs.',
      ai_reason: 'Vient de signer 2 métropoles — besoin d’industrialiser la prospection.',
      target_persona: 'Head of Growth',
      suggested_approach: 'Montrer le gain de temps sur la qualification des collectivités.',
      follow_up_urgency: 'medium',
    },
    {
      company_name: 'Cobalt Studio',
      domain: 'cobalt-studio.example',
      industry: 'Agences & Services créatifs',
      country: 'Suisse',
      employee_count: 28,
      icp_score: 64,
      timing_score: 55,
      ai_summary: 'Agence de design produit et branding basée à Lausanne.',
      ai_reason: 'Croissance stable, pas de signal d’achat fort — à nurturer.',
      target_persona: 'Managing Director',
      suggested_approach: 'Nurturing long terme, contenu sur l’acquisition B2B.',
      follow_up_urgency: 'low',
    },
    {
      company_name: 'Pinewood Foods',
      domain: 'pinewood-foods.example',
      industry: 'FoodTech & Agroalimentaire',
      country: 'France',
      employee_count: 140,
      icp_score: 74,
      timing_score: 69,
      ai_summary: 'Distributeur agroalimentaire B2B en transition numérique.',
      ai_reason: 'Recrute un Head of Sales — réorganisation commerciale en cours.',
      target_persona: 'Head of Sales',
      suggested_approach: 'Accompagner la nouvelle direction commerciale dans son outillage.',
      follow_up_urgency: 'medium',
    },
  ]

  const leads = await Promise.all(
    leadDefs.map((d, i) =>
      prisma.lead.create({
        data: {
          workspace_id: workspace.id,
          company_name: d.company_name,
          domain: d.domain,
          industry: d.industry,
          country: d.country,
          employee_count: d.employee_count,
          icp_score: d.icp_score,
          timing_score: d.timing_score,
          ai_summary: d.ai_summary,
          ai_reason: d.ai_reason,
          target_persona: d.target_persona,
          suggested_approach: d.suggested_approach,
          follow_up_urgency: d.follow_up_urgency,
          email_pattern: '{first}.{last}',
          status: 'discovered',
          source: 'DISCOVERY',
          is_analyzed: true,
          has_ai_summary: true,
          has_signals: true,
          has_contacts: true,
          has_icp_score: true,
          last_scored_at: daysAgo(i + 1),
          created_at: daysAgo(14 - i),
        },
      }),
    ),
  )
  console.log(`✓ ${leads.length} leads with AI analysis`)

  // ── Buying signals (per-lead Signal model) ───────────────────────────────
  const signalSpecs: {
    leadIdx: number
    type: 'FUNDRAISING' | 'HIRING' | 'EXPANSION' | 'NEWS'
    title: string
    description: string
  }[] = [
    {
      leadIdx: 0,
      type: 'FUNDRAISING',
      title: 'Série B de 24 M€',
      description: 'Levée menée par un fonds deeptech européen.',
    },
    {
      leadIdx: 0,
      type: 'HIRING',
      title: '3 postes commerciaux ouverts',
      description: 'Recrutement Account Executive à Lyon.',
    },
    {
      leadIdx: 0,
      type: 'EXPANSION',
      title: 'Ouverture d’un bureau à Munich',
      description: 'Expansion DACH annoncée sur LinkedIn.',
    },
    {
      leadIdx: 1,
      type: 'HIRING',
      title: '3 offres sales-engineer',
      description: 'Publiées cette semaine sur le site carrière.',
    },
    {
      leadIdx: 1,
      type: 'NEWS',
      title: 'Partenariat avec un 3PL européen',
      description: 'Couvert par la presse spécialisée logistique.',
    },
    {
      leadIdx: 2,
      type: 'NEWS',
      title: 'Appel d’offres hospitalier remporté',
      description: 'Contrat-cadre avec un CHU régional.',
    },
    {
      leadIdx: 2,
      type: 'HIRING',
      title: 'Recrutement d’un COO',
      description: 'Poste clé ouvert depuis 2 semaines.',
    },
    {
      leadIdx: 3,
      type: 'HIRING',
      title: 'Nouveau CTO',
      description: 'Arrivé il y a 3 semaines, profil ex-scale-up.',
    },
    {
      leadIdx: 4,
      type: 'FUNDRAISING',
      title: 'Tour de table en préparation',
      description: 'Mentionné par le CEO en interview.',
    },
    {
      leadIdx: 4,
      type: 'NEWS',
      title: 'Fintech à plus forte croissance 2026',
      description: 'Classement HandelsZeitung.',
    },
    {
      leadIdx: 5,
      type: 'EXPANSION',
      title: '2 métropoles signées',
      description: 'Nouveaux contrats collectivités annoncés.',
    },
    {
      leadIdx: 5,
      type: 'HIRING',
      title: 'Recrutement Head of Growth',
      description: 'Structuration de l’équipe acquisition.',
    },
    {
      leadIdx: 7,
      type: 'HIRING',
      title: 'Recrutement Head of Sales',
      description: 'Réorganisation commerciale en cours.',
    },
    {
      leadIdx: 7,
      type: 'NEWS',
      title: 'Lancement d’une marketplace B2B',
      description: 'Transition numérique du distributeur.',
    },
  ]
  for (const s of signalSpecs) {
    await prisma.signal.create({
      data: {
        lead_id: leads[s.leadIdx]!.id,
        type: s.type,
        title: s.title,
        description: s.description,
        source_url: `https://news.example/${leads[s.leadIdx]!.domain}`,
        detected_at: daysAgo(Math.floor(Math.random() * 12) + 1),
      },
    })
  }
  console.log(`✓ ${signalSpecs.length} buying signals`)

  // ── Contacts (2 per lead) ────────────────────────────────────────────────
  const firstNames = [
    'Alice',
    'Bertrand',
    'Camille',
    'Damien',
    'Élodie',
    'Fabien',
    'Gaëlle',
    'Hugo',
    'Inès',
    'Julien',
    'Karim',
    'Léa',
    'Marc',
    'Nadia',
    'Olivier',
    'Pauline',
  ]
  const lastNames = [
    'Martin',
    'Bernard',
    'Dubois',
    'Robert',
    'Petit',
    'Durand',
    'Leroy',
    'Moreau',
    'Simon',
    'Laurent',
    'Lefevre',
    'Roux',
    'Girard',
    'Fontaine',
    'Lemaire',
    'Garnier',
  ]
  const titles = [
    'Head of Sales',
    'VP Marketing',
    'CEO',
    'CTO',
    'COO',
    'Sales Director',
    'Account Executive',
    'Founder',
    'Head of Growth',
    'Chief Revenue Officer',
    'VP Sales',
    'Managing Director',
    'Marketing Manager',
    'Business Developer',
    'Operations Lead',
    'Partnerships Manager',
  ]

  const contacts = []
  for (let i = 0; i < leads.length * 2; i++) {
    const lead = leads[Math.floor(i / 2)]!
    const first = firstNames[i]!
    const last = lastNames[i]!
    const contact = await prisma.contact.create({
      data: {
        workspace_id: workspace.id,
        lead_id: lead.id,
        first_name: first,
        last_name: last,
        full_name: `${first} ${last}`,
        job_title: titles[i] || 'Manager',
        email: `${first.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')}.${last.toLowerCase()}@${lead.domain}`,
        linkedin_url: `https://linkedin.com/in/${first.toLowerCase()}-${last.toLowerCase()}-demo`,
        company_name: lead.company_name,
        country: lead.country,
        linkedin_search_status: 'found',
      },
    })
    contacts.push(contact)
  }
  console.log(`✓ ${contacts.length} contacts`)

  // ── Brainstorm history (Discovery search history) ────────────────────────
  // result_data shape must match BrainstormPanel: { categories: [{ name,
  // description, leads: [{ company_name, domain, industry, country, category,
  // reason, target_persona }] }] }.
  const bLead = (
    company: string,
    domain: string,
    industry: string,
    country: string,
    category: string,
    reason: string,
    persona: string,
  ) => ({
    company_name: company,
    domain,
    industry,
    country,
    category,
    reason,
    target_persona: persona,
  })
  const brainstorms = [
    {
      query: 'Constructeurs de robotique industrielle en France ayant levé des fonds',
      results: 3,
      data: {
        categories: [
          {
            name: 'Robotique industrielle',
            description: 'Constructeurs de robots industriels en phase de croissance.',
            leads: [
              bLead(
                'Helios Robotics',
                'helios-robotics.example',
                'Industrie & Manufacturing',
                'France',
                'Robotique industrielle',
                'Série B récente, équipe commerciale en expansion.',
                'Head of Sales',
              ),
            ],
          },
          {
            name: 'Automatisation & FoodTech',
            description: 'Acteurs industriels en transition numérique.',
            leads: [
              bLead(
                'Pinewood Foods',
                'pinewood-foods.example',
                'FoodTech & Agroalimentaire',
                'France',
                'Automatisation & FoodTech',
                'Recrute un Head of Sales, réorganisation commerciale.',
                'Head of Sales',
              ),
            ],
          },
        ],
      },
    },
    {
      query: 'SaaS B2B logistique en Suisse en phase de scale',
      results: 2,
      data: {
        categories: [
          {
            name: 'SaaS logistique',
            description: 'Éditeurs SaaS B2B dédiés à la logistique et la mobilité.',
            leads: [
              bLead(
                'NimbusLogic',
                'nimbuslogic.example',
                'Logiciels & SaaS',
                'Suisse',
                'SaaS logistique',
                '3 offres sales-engineer ouvertes cette semaine.',
                'VP Sales',
              ),
              bLead(
                'Orbit Mobility',
                'orbit-mobility.example',
                'Transport & Mobilité',
                'France',
                'SaaS logistique',
                'Vient de signer 2 métropoles, prospection à industrialiser.',
                'Head of Growth',
              ),
            ],
          },
        ],
      },
    },
    {
      query: 'Fintech genevoises en forte croissance',
      results: 1,
      data: {
        categories: [
          {
            name: 'Fintech',
            description: 'Plateformes financières genevoises à forte traction.',
            leads: [
              bLead(
                'Quartz Finance',
                'quartz-finance.example',
                'Fintech & Services financiers',
                'Suisse',
                'Fintech',
                'Classée fintech à plus forte croissance 2026.',
                'Chief Revenue Officer',
              ),
            ],
          },
        ],
      },
    },
  ]
  for (const [i, b] of brainstorms.entries()) {
    await prisma.searchHistory.create({
      data: {
        workspace_id: workspace.id,
        query: b.query,
        type: 'brainstorm',
        results_count: b.results,
        result_data: b.data,
        created_at: daysAgo(i * 3 + 1),
      },
    })
  }
  console.log(`✓ ${brainstorms.length} brainstorm searches`)

  // ── Cadences + steps + contacts + executions ─────────────────────────────
  const cadenceDefs: {
    name: string
    status: string
    type: string
    leadIdx: number
    steps: { channel: string; delay_days: number; subject: string | null; message: string }[]
  }[] = [
    {
      name: 'Helios Robotics — outreach commercial',
      status: 'active',
      type: 'mix',
      leadIdx: 0,
      steps: [
        {
          channel: 'linkedin_invite',
          delay_days: 0,
          subject: null,
          message: 'Bonjour {{first_name}}, ravi de me connecter suite à votre Série B.',
        },
        {
          channel: 'email',
          delay_days: 2,
          subject: 'Scaler votre équipe commerciale',
          message:
            'Bonjour {{first_name}}, félicitations pour la levée. Je voulais partager comment...',
        },
      ],
    },
    {
      name: 'NimbusLogic — relance prospects',
      status: 'paused',
      type: 'email_only',
      leadIdx: 1,
      steps: [
        {
          channel: 'email',
          delay_days: 0,
          subject: 'Une idée pour vos sales engineers',
          message: 'Bonjour {{first_name}}, j’ai vu vos 3 offres sales-engineer...',
        },
        {
          channel: 'email',
          delay_days: 4,
          subject: 'Suite à mon précédent message',
          message: 'Bonjour {{first_name}}, je me permets un suivi rapide...',
        },
      ],
    },
    {
      name: 'Quartz Finance — comptes VIP',
      status: 'draft',
      type: 'linkedin_only',
      leadIdx: 4,
      steps: [
        {
          channel: 'linkedin_invite',
          delay_days: 0,
          subject: null,
          message:
            'Bonjour {{first_name}}, je suis votre parcours chez Quartz Finance avec intérêt.',
        },
        {
          channel: 'linkedin_message',
          delay_days: 3,
          subject: null,
          message: 'Merci pour la connexion {{first_name}} ! Auriez-vous 15 min cette semaine ?',
        },
      ],
    },
  ]

  for (const cfg of cadenceDefs) {
    const cadence = await prisma.cadence.create({
      data: {
        workspace_id: workspace.id,
        created_by: user.id,
        name: cfg.name,
        type: cfg.type,
        mode: 'auto',
        status: cfg.status,
        started_at: cfg.status === 'active' || cfg.status === 'paused' ? daysAgo(11) : null,
      },
    })
    const steps = []
    for (const [idx, s] of cfg.steps.entries()) {
      steps.push(
        await prisma.cadenceStep.create({
          data: { cadence_id: cadence.id, step_number: idx + 1, ...s },
        }),
      )
    }
    const linked = contacts.filter((c) => c.lead_id === leads[cfg.leadIdx]!.id)
    for (const c of linked) {
      await prisma.cadenceContact.create({
        data: {
          cadence_id: cadence.id,
          contact_id: c.id,
          lead_id: c.lead_id,
          status:
            cfg.status === 'active'
              ? 'in_progress'
              : cfg.status === 'paused'
                ? 'in_progress'
                : 'pending',
        },
      })
    }

    // Executions only for launched cadences (active / paused).
    if (cfg.status === 'active') {
      // contact 0: step1 sent, step2 replied. contact 1: step1 sent, step2 scheduled.
      await prisma.cadenceExecution.create({
        data: {
          cadence_id: cadence.id,
          contact_id: linked[0]!.id,
          step_id: steps[0]!.id,
          status: 'sent',
          scheduled_at: daysAgo(3),
          sent_at: daysAgo(3),
        },
      })
      await prisma.cadenceExecution.create({
        data: {
          cadence_id: cadence.id,
          contact_id: linked[0]!.id,
          step_id: steps[1]!.id,
          status: 'replied',
          scheduled_at: daysAgo(1),
          sent_at: daysAgo(1),
          replied_at: daysAgo(0),
        },
      })
      await prisma.cadenceExecution.create({
        data: {
          cadence_id: cadence.id,
          contact_id: linked[1]!.id,
          step_id: steps[0]!.id,
          status: 'sent',
          scheduled_at: daysAgo(3),
          sent_at: daysAgo(3),
        },
      })
      await prisma.cadenceExecution.create({
        data: {
          cadence_id: cadence.id,
          contact_id: linked[1]!.id,
          step_id: steps[1]!.id,
          status: 'scheduled',
          scheduled_at: daysFromNow(1),
        },
      })
    } else if (cfg.status === 'paused') {
      for (const c of linked) {
        await prisma.cadenceExecution.create({
          data: {
            cadence_id: cadence.id,
            contact_id: c.id,
            step_id: steps[0]!.id,
            status: 'sent',
            scheduled_at: daysAgo(10),
            sent_at: daysAgo(10),
          },
        })
        await prisma.cadenceExecution.create({
          data: {
            cadence_id: cadence.id,
            contact_id: c.id,
            step_id: steps[1]!.id,
            status: 'sent',
            scheduled_at: daysAgo(6),
            sent_at: daysAgo(6),
          },
        })
      }
    }
  }
  console.log(`✓ ${cadenceDefs.length} cadences with steps + executions`)

  // ── Deals across pipeline stages ─────────────────────────────────────────
  const dealDefs = [
    {
      leadIdx: 0,
      stageIdx: 3,
      amount: 48000,
      priority: 'high',
      next_action: 'Envoyer la proposition commerciale',
      deal_source: 'linkedin_outbound',
      blocking_status: null,
    },
    {
      leadIdx: 4,
      stageIdx: 4,
      amount: 85000,
      priority: 'high',
      next_action: 'Appel de négociation tarifaire',
      deal_source: 'referral',
      blocking_status: 'awaiting_client',
    },
    {
      leadIdx: 1,
      stageIdx: 2,
      amount: 32000,
      priority: 'medium',
      next_action: 'Planifier la démo produit',
      deal_source: 'cold_email',
      blocking_status: null,
    },
    {
      leadIdx: 5,
      stageIdx: 1,
      amount: 27000,
      priority: 'medium',
      next_action: 'Qualifier le besoin',
      deal_source: 'linkedin_outbound',
      blocking_status: null,
    },
    {
      leadIdx: 2,
      stageIdx: 0,
      amount: 15000,
      priority: 'low',
      next_action: 'Premier contact',
      deal_source: 'inbound',
      blocking_status: null,
    },
    {
      leadIdx: 7,
      stageIdx: 2,
      amount: 41000,
      priority: 'medium',
      next_action: 'Relancer après la démo',
      deal_source: 'cold_email',
      blocking_status: 'action_needed',
    },
    {
      leadIdx: 3,
      stageIdx: 5,
      amount: 56000,
      priority: 'high',
      next_action: 'Signature du contrat',
      deal_source: 'referral',
      blocking_status: null,
    },
  ]
  for (const d of dealDefs) {
    const lead = leads[d.leadIdx]!
    await prisma.deal.create({
      data: {
        workspace_id: workspace.id,
        lead_id: lead.id,
        stage_id: stages[d.stageIdx]!.id,
        name: `${lead.company_name} — ${stageDefs[d.stageIdx]!.name}`,
        amount: d.amount,
        currency: 'CHF',
        priority: d.priority,
        next_action: d.next_action,
        next_action_date: daysFromNow(Math.floor(Math.random() * 7) + 1),
        deal_source: d.deal_source,
        blocking_status: d.blocking_status,
        close_date: daysFromNow(Math.floor(Math.random() * 40) + 10),
        stage_entered_at: daysAgo(Math.floor(Math.random() * 12) + 1),
      },
    })
  }
  console.log(`✓ ${dealDefs.length} deals across the pipeline`)

  // ── Global companies + signal rules + detected signals (Signals page) ────
  const globalCompanyDefs = [
    {
      name: 'Helios Robotics',
      domain: 'helios-robotics.example',
      country: 'France',
      industry: 'Robotique',
    },
    { name: 'NimbusLogic', domain: 'nimbuslogic.example', country: 'Suisse', industry: 'SaaS' },
    {
      name: 'Quartz Finance',
      domain: 'quartz-finance.example',
      country: 'Suisse',
      industry: 'Fintech',
    },
    {
      name: 'Orbit Mobility',
      domain: 'orbit-mobility.example',
      country: 'France',
      industry: 'Mobilité',
    },
    { name: 'Atlas Bio', domain: 'atlas-bio.example', country: 'France', industry: 'Medtech' },
    {
      name: 'Pinewood Foods',
      domain: 'pinewood-foods.example',
      country: 'France',
      industry: 'FoodTech',
    },
  ]
  const globalCompanies = await Promise.all(
    globalCompanyDefs.map((g) =>
      prisma.globalCompany.create({
        data: {
          name: g.name,
          domain: g.domain,
          country: g.country,
          industry: g.industry,
          status: 'ACTIVE',
          source: 'DISCOVERY_AI_HAIKU',
          dataQuality: 0.7,
        },
      }),
    ),
  )

  const ruleDefs: {
    name: string
    signalType: 'FUNDING' | 'HIRING_KEY_ROLE' | 'EXPANSION_SIGNAL' | 'NEW_EXECUTIVE'
    sourceType: 'GOOGLE_NEWS_RSS' | 'UNIPILE'
  }[] = [
    {
      name: 'Levées de fonds — France & Suisse',
      signalType: 'FUNDING',
      sourceType: 'GOOGLE_NEWS_RSS',
    },
    {
      name: 'Recrutements clés (Sales / Revenue)',
      signalType: 'HIRING_KEY_ROLE',
      sourceType: 'UNIPILE',
    },
    {
      name: 'Expansions & nouveaux bureaux',
      signalType: 'EXPANSION_SIGNAL',
      sourceType: 'GOOGLE_NEWS_RSS',
    },
    { name: 'Nominations de dirigeants', signalType: 'NEW_EXECUTIVE', sourceType: 'UNIPILE' },
  ]
  const rules = await Promise.all(
    ruleDefs.map((r) =>
      prisma.signalRule.create({
        data: {
          workspaceId: workspace.id,
          name: r.name,
          mode: 'SURVEILLANCE',
          signalType: r.signalType,
          sourceType: r.sourceType,
          isActive: true,
          scoreWeight: 25,
          frequency: 'DAILY',
          nextRunAt: daysFromNow(1),
        },
      }),
    ),
  )

  const detectedDefs: {
    ruleIdx: number
    companyIdx: number
    signalType: 'FUNDING' | 'HIRING_KEY_ROLE' | 'EXPANSION_SIGNAL' | 'NEW_EXECUTIVE'
    title: string
    summary: string
    status: 'NEW' | 'ACTED_ON' | 'RESOLVED'
  }[] = [
    {
      ruleIdx: 0,
      companyIdx: 0,
      signalType: 'FUNDING',
      title: 'Helios Robotics lève 24 M€ en Série B',
      summary: 'Tour mené par un fonds deeptech européen.',
      status: 'NEW',
    },
    {
      ruleIdx: 0,
      companyIdx: 2,
      signalType: 'FUNDING',
      title: 'Quartz Finance prépare un nouveau tour',
      summary: 'Mentionné par le CEO en interview presse.',
      status: 'NEW',
    },
    {
      ruleIdx: 1,
      companyIdx: 1,
      signalType: 'HIRING_KEY_ROLE',
      title: 'NimbusLogic recrute 3 sales engineers',
      summary: 'Offres publiées cette semaine.',
      status: 'ACTED_ON',
    },
    {
      ruleIdx: 1,
      companyIdx: 3,
      signalType: 'HIRING_KEY_ROLE',
      title: 'Orbit Mobility recrute un Head of Growth',
      summary: 'Structuration de l’équipe acquisition.',
      status: 'NEW',
    },
    {
      ruleIdx: 1,
      companyIdx: 5,
      signalType: 'HIRING_KEY_ROLE',
      title: 'Pinewood Foods recrute un Head of Sales',
      summary: 'Réorganisation commerciale en cours.',
      status: 'NEW',
    },
    {
      ruleIdx: 2,
      companyIdx: 0,
      signalType: 'EXPANSION_SIGNAL',
      title: 'Helios Robotics ouvre un bureau à Munich',
      summary: 'Expansion DACH annoncée sur LinkedIn.',
      status: 'RESOLVED',
    },
    {
      ruleIdx: 2,
      companyIdx: 3,
      signalType: 'EXPANSION_SIGNAL',
      title: 'Orbit Mobility signe 2 nouvelles métropoles',
      summary: 'Contrats collectivités annoncés.',
      status: 'ACTED_ON',
    },
    {
      ruleIdx: 3,
      companyIdx: 4,
      signalType: 'NEW_EXECUTIVE',
      title: 'Atlas Bio nomme un nouveau COO',
      summary: 'Poste clé pourvu il y a 2 semaines.',
      status: 'NEW',
    },
    {
      ruleIdx: 3,
      companyIdx: 1,
      signalType: 'NEW_EXECUTIVE',
      title: 'NimbusLogic accueille un VP Sales',
      summary: 'Profil ex-scale-up logistique.',
      status: 'NEW',
    },
    {
      ruleIdx: 0,
      companyIdx: 4,
      signalType: 'FUNDING',
      title: 'Atlas Bio sécurise une subvention deeptech',
      summary: 'Financement public pour l’industrialisation.',
      status: 'RESOLVED',
    },
  ]
  for (const [i, d] of detectedDefs.entries()) {
    await prisma.detectedSignal.create({
      data: {
        workspaceId: workspace.id,
        ruleId: rules[d.ruleIdx]!.id,
        globalCompanyId: globalCompanies[d.companyIdx]!.id,
        signalType: d.signalType,
        title: d.title,
        summary: d.summary,
        detectedCompanyName: globalCompanyDefs[d.companyIdx]!.name,
        rawData: { seeded: true },
        sourceUrl: `https://news.example/signal/${i}`,
        scoreWeight: 25,
        status: d.status,
        deduplicationKey: `demo-signal-${i}`,
        detectedAt: daysAgo(Math.floor(Math.random() * 10) + 1),
      },
    })
  }
  console.log(
    `✓ ${globalCompanies.length} global companies, ${rules.length} signal rules, ${detectedDefs.length} detected signals`,
  )

  // ── Notifications (the bell) ─────────────────────────────────────────────
  await prisma.notification.createMany({
    data: [
      {
        workspace_id: workspace.id,
        type: 'reply_received',
        title: 'Réponse reçue de Alice Martin',
        message: 'Helios Robotics — intéressée par un échange',
        created_at: daysAgo(0),
      },
      {
        workspace_id: workspace.id,
        type: 'deal_created',
        title: 'Nouveau deal créé',
        message: 'Verdant Energy — étape Gagné',
        created_at: daysAgo(2),
      },
      {
        workspace_id: workspace.id,
        type: 'cadence_completed',
        title: 'Cadence terminée',
        message: 'NimbusLogic — relance prospects',
        is_read: true,
        created_at: daysAgo(4),
      },
    ],
  })
  console.log('✓ 3 notifications')

  // ── Summary ──────────────────────────────────────────────────────────────
  console.log('')
  console.log('────────────────────────────────────────────────────')
  console.log('✅ Demo seed complete')
  console.log('')
  console.log(`   Workspace:  ${DEMO_WORKSPACE}`)
  console.log(`   Login:      ${OWNER_EMAIL}`)
  if (!USING_EXISTING_ACCOUNT) console.log(`   Password:   ${OWNER_PASSWORD}`)
  console.log(`   Leads:      ${leads.length}   Contacts: ${contacts.length}`)
  console.log(`   Cadences:   ${cadenceDefs.length}   Deals: ${dealDefs.length}`)
  console.log(`   Signals:    ${signalSpecs.length} buying + ${detectedDefs.length} detected`)
  console.log('────────────────────────────────────────────────────')

  await prisma.$disconnect()
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
