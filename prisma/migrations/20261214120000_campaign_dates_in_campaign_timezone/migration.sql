-- Campaign dates used to be saved as noon UTC. Move open campaigns to whole days in the campaign time zone:
-- start at local midnight and end at the last millisecond of the end date.
UPDATE "Campaign"
SET "startAt" = ("startAt"::date::timestamp AT TIME ZONE "timezone") AT TIME ZONE 'UTC'
WHERE "archivedAt" IS NULL
    AND "status" IN ('DRAFT', 'SCHEDULED', 'ACTIVE')
    AND "startAt"::time = TIME '12:00';

UPDATE "Campaign"
SET "endAt" = (("endAt"::date + TIME '23:59:59.999') AT TIME ZONE "timezone") AT TIME ZONE 'UTC'
WHERE "archivedAt" IS NULL
    AND "status" IN ('DRAFT', 'SCHEDULED', 'ACTIVE')
    AND "endAt"::time = TIME '12:00';
