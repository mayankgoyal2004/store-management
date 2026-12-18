-- Product/org GST defaults to 0 (new orgs); leave existing category rates unchanged.
ALTER TABLE "Organization" ALTER COLUMN "defaultGstRate" SET DEFAULT 0;
