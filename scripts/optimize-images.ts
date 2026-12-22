import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

interface ImageJob {
  slug: string;
  source: string;
}

const IMAGE_JOBS: ImageJob[] = [
  // Existing P1 self-hosted images
  { slug: 'lake-como', source: 'public/images/hotel_palazzo_como_1797878797138.jpg' },
  { slug: 'amalfi-coast', source: 'public/images/hotel_maison_amalfi_1797878795936.jpg' },
  { slug: 'paris', source: 'public/images/hotel_vermeil_paris_1797878798341.jpg' },
  { slug: 'st-moritz', source: 'public/images/hotel_chalet_stmoritz_1797878799587.jpg' },
  { slug: 'kyoto', source: 'public/images/hotel_kanso_kyoto_1797878798104.jpg' },
  { slug: 'maldives', source: 'public/images/hotel_serena_maldives_1797878797482.jpg' },
  // P2 generated destination photography
  { slug: 'udaipur', source: 'src/assets/images/dest_udaipur_palace_1797959779527.jpg' },
  { slug: 'jaipur', source: 'src/assets/images/dest_jaipur_haveli_1797959779481.jpg' },
  { slug: 'alleppey', source: 'src/assets/images/dest_kerala_backwaters_1797959779066.jpg' },
  { slug: 'santorini', source: 'src/assets/images/dest_santorini_caldera_1797959779560.jpg' },
  { slug: 'mallorca', source: 'src/assets/images/dest_mallorca_finca_1797959779980.jpg' },
  { slug: 'marrakech', source: 'src/assets/images/dest_marrakech_riad_1797959780926.jpg' },
  { slug: 'tokyo', source: 'src/assets/images/dest_tokyo_sanctuary_1797959796679.jpg' },
  { slug: 'bali', source: 'src/assets/images/dest_bali_jungle_1797959798048.jpg' },
  { slug: 'seychelles', source: 'src/assets/images/dest_seychelles_granite_1797959796992.jpg' },
  { slug: 'cape-town', source: 'src/assets/images/dest_capetown_coast_1797959798532.jpg' },
  { slug: 'big-sur', source: 'src/assets/images/dest_bigsur_cliffs_1797959798894.jpg' },
  { slug: 'patagonia', source: 'src/assets/images/dest_patagonia_lodge_1797959800787.jpg' },
];

const WIDTHS = [
  { width: 800, quality: 78 },
  { width: 1600, quality: 82 },
] as const;

async function main(): Promise<void> {
  const outDir = path.resolve('public/images');
  await fs.mkdir(outDir, { recursive: true });

  let totalBytes = 0;

  for (const job of IMAGE_JOBS) {
    const srcPath = path.resolve(job.source);
    const exists = await fs
      .access(srcPath)
      .then(() => true)
      .catch(() => false);

    if (!exists) {
      throw new Error(`Missing source image: ${job.source}`);
    }

    for (const spec of WIDTHS) {
      const outPath = path.join(outDir, `${job.slug}-${spec.width}.webp`);
      const info = await sharp(srcPath)
        .resize({ width: spec.width, withoutEnlargement: true })
        .webp({ quality: spec.quality, effort: 5 })
        .toFile(outPath);
      totalBytes += info.size;
    }
    console.log(`Optimized ${job.slug} -> 800w & 1600w WebP`);
  }

  console.log(
    `Done: ${IMAGE_JOBS.length * WIDTHS.length} WebP files (${(totalBytes / (1024 * 1024)).toFixed(2)} MB total).`,
  );
}

main().catch((err) => {
  console.error('Image optimization failed:', err);
  process.exitCode = 1;
});
