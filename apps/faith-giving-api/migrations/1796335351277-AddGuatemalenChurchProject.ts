import { MigrationInterface, QueryRunner } from 'typeorm';

const projectId = 8;
const projectLabel = 'Guatemalen Church';

export class AddGuatemalenChurchProject1796335351277 implements MigrationInterface {
    public async up(queryRunner: QueryRunner): Promise<void> {
        const projects = await queryRunner.query(`
            INSERT INTO offering_type (id, label, disabled, "activeInd", is_project)
            VALUES ($1, $2, FALSE, 'A', TRUE)
            ON CONFLICT (id) DO UPDATE
            SET disabled = FALSE, "activeInd" = 'A'
            WHERE offering_type.is_project AND offering_type.label = EXCLUDED.label
            RETURNING id
        `, [projectId, projectLabel]);

        if (projects.length === 0) {
            throw new Error(`Giving fund ID ${projectId} is already in use.`);
        }
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        // Keep the fund ID and label available for past gifts.
        await queryRunner.query(`
            UPDATE offering_type
            SET disabled = TRUE, "activeInd" = 'I'
            WHERE id = $1 AND label = $2 AND is_project
        `, [projectId, projectLabel]);
    }
}
