/**
 * scripts/seed-demo.ts
 *
 * Creates 3 demo accounts with fully pre-built profiles for the hackathon demo.
 * Run:  npx tsx scripts/seed-demo.ts
 *
 * Each account has:
 *   - Supabase auth user (via admin API)
 *   - User row in Prisma
 *   - Active ResumeProfile with parsed skills / experience / education / projects
 *   - QuizResult (adaptive) with career match
 *   - CareerRoadmap (active)
 */

import { PrismaClient } from '@prisma/client';
import { createClient } from '@supabase/supabase-js';

const prisma = new PrismaClient();

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } },
);

// ── Demo profiles ──────────────────────────────────────────────────────────────

const DEMO_ACCOUNTS = [
  {
    email: 'demo.developer@sensei.ai',
    password: 'Demo@2025!',
    name: 'Arjun Sharma',
    career: 'Full Stack Developer',
    resume: {
      fullName: 'Arjun Sharma',
      contactEmail: 'arjun.sharma@gmail.com',
      contactPhone: '+91 98765 43210',
      summary: '3 years building production web apps with React and Node.js. Strong problem solver who loves clean APIs and fast UIs.',
      links: { linkedin: 'https://linkedin.com/in/arjunsharma', github: 'https://github.com/arjunsharma' },
      skills: [
        { name: 'React', category: 'Frontend', level: 'advanced', confidence: 0.9, source: 'resume' },
        { name: 'Node.js', category: 'Backend', level: 'intermediate', confidence: 0.85, source: 'resume' },
        { name: 'TypeScript', category: 'Language', level: 'intermediate', confidence: 0.85, source: 'resume' },
        { name: 'PostgreSQL', category: 'Database', level: 'intermediate', confidence: 0.8, source: 'resume' },
        { name: 'REST APIs', category: 'Backend', level: 'advanced', confidence: 0.9, source: 'resume' },
        { name: 'Git', category: 'DevOps', level: 'advanced', confidence: 0.95, source: 'resume' },
        { name: 'Docker', category: 'DevOps', level: 'beginner', confidence: 0.65, source: 'resume' },
        { name: 'AWS', category: 'Cloud', level: 'beginner', confidence: 0.6, source: 'resume' },
      ],
      experience: [
        {
          title: 'Software Developer',
          company: 'Infosys',
          startDate: 'Jun 2022',
          endDate: 'Present',
          description: 'Built microservices for a banking portal serving 500K users. Reduced API response times by 40% through caching and query optimisation. Led frontend migration from Angular to React.',
        },
        {
          title: 'Intern — Web Development',
          company: 'Startup Hub Bangalore',
          startDate: 'Jan 2022',
          endDate: 'May 2022',
          description: 'Developed features for an e-commerce platform. Integrated Razorpay payment gateway.',
        },
      ],
      education: [
        { degree: 'B.Tech', field: 'Computer Science', institution: 'NIT Surathkal', year: '2022', gpa: '8.4' },
      ],
      certifications: [
        { name: 'AWS Certified Cloud Practitioner', issuer: 'Amazon Web Services', year: '2023' },
      ],
      projects: [
        {
          name: 'DevTrack',
          description: 'Open-source project management tool built with Next.js and Prisma. 300+ GitHub stars.',
          technologies: ['Next.js', 'Prisma', 'PostgreSQL', 'Tailwind CSS'],
        },
        {
          name: 'QuickBill',
          description: 'GST invoice generator for freelancers. Handles PDF generation and email delivery.',
          technologies: ['React', 'Node.js', 'PDFKit'],
        },
      ],
    },
    quiz: {
      careerPath: 'Full Stack Developer',
      score: 82,
      interests: ['web development', 'open source', 'system design'],
      skills: ['React', 'Node.js', 'TypeScript', 'PostgreSQL'],
      personality: { workStyle: 'collaborative', values: ['impact', 'growth'], pace: 'fast' },
    },
    roadmap: {
      title: 'Path to Senior Full Stack Developer',
      careerGoal: 'Senior Full Stack Developer',
      timeframeMonths: 12,
      learningStyle: 'project-based',
      budget: 'medium',
    },
  },

  {
    email: 'demo.datascientist@sensei.ai',
    password: 'Demo@2025!',
    name: 'Priya Nair',
    career: 'Data Scientist',
    resume: {
      fullName: 'Priya Nair',
      contactEmail: 'priya.nair@gmail.com',
      contactPhone: '+91 97654 32109',
      summary: 'Data scientist with 2 years of experience in ML pipelines and NLP. Published researcher with a focus on applied AI for healthcare.',
      links: { linkedin: 'https://linkedin.com/in/priyanair', github: 'https://github.com/priyanair' },
      skills: [
        { name: 'Python', category: 'Language', level: 'advanced', confidence: 0.95, source: 'resume' },
        { name: 'Machine Learning', category: 'AI/ML', level: 'intermediate', confidence: 0.85, source: 'resume' },
        { name: 'PyTorch', category: 'AI/ML', level: 'intermediate', confidence: 0.8, source: 'resume' },
        { name: 'Pandas', category: 'Data', level: 'advanced', confidence: 0.9, source: 'resume' },
        { name: 'SQL', category: 'Database', level: 'intermediate', confidence: 0.8, source: 'resume' },
        { name: 'NLP', category: 'AI/ML', level: 'intermediate', confidence: 0.8, source: 'resume' },
        { name: 'Scikit-learn', category: 'AI/ML', level: 'advanced', confidence: 0.9, source: 'resume' },
        { name: 'Tableau', category: 'Visualization', level: 'beginner', confidence: 0.65, source: 'resume' },
      ],
      experience: [
        {
          title: 'Data Scientist',
          company: 'Apollo Hospitals (Data & AI Team)',
          startDate: 'Aug 2023',
          endDate: 'Present',
          description: 'Built a readmission-risk prediction model (AUC 0.87) that reduced 30-day readmissions by 12%. Developed NLP pipeline to extract diagnoses from unstructured clinical notes.',
        },
        {
          title: 'Data Analyst Intern',
          company: 'Fractal Analytics',
          startDate: 'Jan 2023',
          endDate: 'Jul 2023',
          description: 'Analysed customer churn data for a telecom client. Delivered dashboard reducing churn identification time by 60%.',
        },
      ],
      education: [
        { degree: 'M.Sc', field: 'Data Science', institution: 'IIT Madras', year: '2023', gpa: '9.1' },
        { degree: 'B.Sc', field: 'Statistics', institution: 'Presidency College Chennai', year: '2021', gpa: '8.7' },
      ],
      certifications: [
        { name: 'Deep Learning Specialisation', issuer: 'Coursera / deeplearning.ai', year: '2022' },
        { name: 'Google Data Analytics Certificate', issuer: 'Google', year: '2022' },
      ],
      projects: [
        {
          name: 'MediNLP',
          description: 'Clinical text analysis system for extracting drug interactions from discharge summaries. Published at NLP4Health workshop.',
          technologies: ['Python', 'BERT', 'spaCy', 'FastAPI'],
        },
        {
          name: 'CropYield AI',
          description: 'Satellite imagery + weather data model predicting district-level crop yields for Maharashtra.',
          technologies: ['PyTorch', 'Rasterio', 'XGBoost'],
        },
      ],
    },
    quiz: {
      careerPath: 'Data Scientist',
      score: 88,
      interests: ['machine learning', 'healthcare AI', 'research'],
      skills: ['Python', 'PyTorch', 'NLP', 'Scikit-learn'],
      personality: { workStyle: 'analytical', values: ['impact', 'research'], pace: 'steady' },
    },
    roadmap: {
      title: 'Path to Senior Data Scientist / ML Engineer',
      careerGoal: 'Senior Data Scientist',
      timeframeMonths: 10,
      learningStyle: 'research-driven',
      budget: 'low',
    },
  },

  {
    email: 'demo.fresher@sensei.ai',
    password: 'Demo@2025!',
    name: 'Rohan Mehta',
    career: 'Software Engineer',
    resume: {
      fullName: 'Rohan Mehta',
      contactEmail: 'rohan.mehta@gmail.com',
      contactPhone: '+91 96543 21098',
      summary: 'Final year B.Tech student passionate about competitive programming and backend systems. Strong fundamentals, 3 internships completed.',
      links: { linkedin: 'https://linkedin.com/in/rohanmehta', github: 'https://github.com/rohanmehta' },
      skills: [
        { name: 'C++', category: 'Language', level: 'advanced', confidence: 0.9, source: 'resume' },
        { name: 'Java', category: 'Language', level: 'intermediate', confidence: 0.8, source: 'resume' },
        { name: 'Python', category: 'Language', level: 'intermediate', confidence: 0.75, source: 'resume' },
        { name: 'Data Structures & Algorithms', category: 'CS Fundamentals', level: 'advanced', confidence: 0.9, source: 'resume' },
        { name: 'Spring Boot', category: 'Backend', level: 'beginner', confidence: 0.6, source: 'resume' },
        { name: 'MySQL', category: 'Database', level: 'intermediate', confidence: 0.75, source: 'resume' },
        { name: 'Git', category: 'DevOps', level: 'intermediate', confidence: 0.8, source: 'resume' },
      ],
      experience: [
        {
          title: 'SDE Intern',
          company: 'Zoho Corporation',
          startDate: 'May 2024',
          endDate: 'Jul 2024',
          description: 'Built REST APIs for a CRM module using Spring Boot. Wrote unit tests achieving 85% coverage.',
        },
        {
          title: 'Backend Intern',
          company: 'Juspay',
          startDate: 'Dec 2023',
          endDate: 'Feb 2024',
          description: 'Worked on payment routing logic. Implemented a retry mechanism reducing failed transactions by 8%.',
        },
      ],
      education: [
        { degree: 'B.Tech', field: 'Information Technology', institution: 'VIT Vellore', year: '2025', gpa: '8.9' },
      ],
      certifications: [
        { name: 'Java Programming Masterclass', issuer: 'Udemy', year: '2023' },
      ],
      projects: [
        {
          name: 'CodeBattle',
          description: 'Competitive programming platform with live judge. Handles 200 concurrent submissions.',
          technologies: ['Java', 'Spring Boot', 'Redis', 'Docker'],
        },
        {
          name: 'CampusEats',
          description: 'College canteen ordering system used by 1,200 students daily at VIT.',
          technologies: ['React', 'Node.js', 'MongoDB'],
        },
      ],
    },
    quiz: {
      careerPath: 'Backend Software Engineer',
      score: 74,
      interests: ['competitive programming', 'system design', 'open source'],
      skills: ['C++', 'Java', 'Data Structures & Algorithms', 'Spring Boot'],
      personality: { workStyle: 'independent', values: ['growth', 'challenge'], pace: 'fast' },
    },
    roadmap: {
      title: 'Landing First Full-Time SDE Role',
      careerGoal: 'Software Engineer (Backend)',
      timeframeMonths: 6,
      learningStyle: 'hands-on',
      budget: 'low',
    },
  },
];

// ── Seed function ──────────────────────────────────────────────────────────────

async function seedAccount(account: typeof DEMO_ACCOUNTS[0]) {
  console.log(`\n▶ Seeding: ${account.email}`);

  // 1. Create Supabase auth user (ignore if already exists)
  let userId: string;
  const { data: existing } = await supabaseAdmin.auth.admin.listUsers();
  const found = existing?.users?.find((u) => u.email === account.email);

  if (found) {
    userId = found.id;
    console.log(`  Auth user exists: ${userId}`);
  } else {
    const { data, error } = await supabaseAdmin.auth.admin.createUser({
      email: account.email,
      password: account.password,
      email_confirm: true,
      user_metadata: { full_name: account.name },
    });
    if (error) throw new Error(`Auth create failed: ${error.message}`);
    userId = data.user.id;
    console.log(`  Auth user created: ${userId}`);
  }

  // 2. Upsert User row
  await prisma.user.upsert({
    where: { id: userId },
    update: { name: account.name, skills: account.resume.skills.map((s) => s.name) },
    create: {
      id: userId,
      email: account.email,
      name: account.name,
      skills: account.resume.skills.map((s) => s.name),
    },
  });

  // 3. Deactivate old resume profiles, create fresh one
  await prisma.resumeProfile.updateMany({
    where: { userId, isActive: true },
    data: { isActive: false },
  });

  const resume = await prisma.resumeProfile.create({
    data: {
      userId,
      version: 1,
      isActive: true,
      isDraft: false,
      fullName: account.resume.fullName,
      contactEmail: account.resume.contactEmail,
      contactPhone: account.resume.contactPhone,
      summary: account.resume.summary,
      links: account.resume.links as object,
      skills: account.resume.skills as unknown as object,
      experience: account.resume.experience as unknown as object,
      education: account.resume.education as unknown as object,
      certifications: account.resume.certifications as unknown as object,
      projects: account.resume.projects as unknown as object,
      parsedAt: new Date(),
      modelVersion: 'seed-v1',
      userConfirmed: true,
      confirmedAt: new Date(),
      rawText: `${account.resume.fullName}\n${account.resume.summary}`,
    },
    select: { id: true },
  });
  console.log(`  Resume profile: ${resume.id}`);

  // 4. Create quiz result
  const quiz = await prisma.quizResult.create({
    data: {
      userId,
      kind: 'adaptive',
      answers: {},
      careerPath: account.quiz.careerPath,
      score: account.quiz.score,
      interests: account.quiz.interests,
      skills: account.quiz.skills,
      personality: account.quiz.personality as object,
      completedAt: new Date(),
    },
    select: { id: true },
  });
  console.log(`  Quiz result: ${quiz.id}`);

  // 5. Create roadmap (minimal placeholder — lets the roadmap page work)
  await prisma.careerRoadmap.updateMany({
    where: { userId, isActive: true },
    data: { isActive: false },
  });

  const roadmapData = {
    title: account.roadmap.title,
    careerGoal: account.roadmap.careerGoal,
    targetRole: account.roadmap.careerGoal,
    timeframeMonths: account.roadmap.timeframeMonths,
    currentLevel: 'intermediate',
    phases: [
      {
        id: 'ph1',
        title: 'Foundation',
        durationWeeks: 4,
        focus: 'Fill core skill gaps',
        milestones: [
          { id: 'ms1', title: 'Complete 2 relevant online courses', isComplete: true, durationDays: 14 },
          { id: 'ms2', title: 'Build a small demo project', isComplete: false, durationDays: 14, resources: ['Official docs'] },
        ],
      },
      {
        id: 'ph2',
        title: 'Build',
        durationWeeks: 8,
        focus: 'Real projects and portfolio',
        milestones: [
          { id: 'ms3', title: 'Ship a production-ready side project', isComplete: false, durationDays: 30 },
          { id: 'ms4', title: 'Contribute to 2 open-source issues', isComplete: false, durationDays: 21 },
        ],
      },
      {
        id: 'ph3',
        title: 'Interview Ready',
        durationWeeks: 4,
        focus: 'Job search and interview prep',
        milestones: [
          { id: 'ms5', title: 'Complete 50 LeetCode problems', isComplete: false, durationDays: 21, resources: ['LeetCode', 'NeetCode.io'] },
          { id: 'ms6', title: 'Apply to 20 roles and get 3 interviews', isComplete: false, durationDays: 14 },
        ],
      },
    ],
    resources: [],
    nextSteps: [`Start your ${account.roadmap.careerGoal} journey today`],
  };

  const roadmap = await prisma.careerRoadmap.create({
    data: {
      userId,
      title: account.roadmap.title,
      careerGoal: account.roadmap.careerGoal,
      timeframeMonths: account.roadmap.timeframeMonths,
      learningStyle: account.roadmap.learningStyle,
      budget: account.roadmap.budget,
      roadmapData: roadmapData as unknown as object,
      milestones: { total: 6, completed: 1 } as unknown as object,
      progress: 16.67,
      isActive: true,
    },
    select: { id: true },
  });
  console.log(`  Roadmap: ${roadmap.id}`);

  console.log(`  ✓ ${account.name} seeded`);
  return { userId, email: account.email, password: account.password };
}

async function main() {
  console.log('Sensei.AI — Demo Account Seeder\n');

  const results: Array<{ email: string; password: string }> = [];

  for (const account of DEMO_ACCOUNTS) {
    const r = await seedAccount(account);
    results.push({ email: r.email, password: r.password });
  }

  console.log('\n══════════════════════════════════════════');
  console.log('Demo accounts ready:');
  results.forEach((r) => console.log(`  ${r.email}  /  ${r.password}`));
  console.log('══════════════════════════════════════════\n');

  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  prisma.$disconnect();
  process.exit(1);
});
