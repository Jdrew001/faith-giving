import { MigrationInterface, QueryRunner } from 'typeorm';

const projectId = 8;
const originalLabel = 'Guatemalen Church';
const correctedLabel = 'Guatemalan Church';

export class RenameGuatemalanChurchProject1796346625778 implements MigrationInterface {
    public async up(queryRunner: QueryRunner): Promise<void> {
        await this.renameProject(queryRunner, originalLabel, correctedLabel);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await this.renameProject(queryRunner, correctedLabel, originalLabel);
    }

    private async renameProject(queryRunner: QueryRunner, previousLabel: string, nextLabel: string): Promise<void> {
        const { affected } = await queryRunner.query(`
            UPDATE offering_type
            SET label = $3
            WHERE id = $1 AND is_project AND label IN ($2, $3)
        `, [projectId, previousLabel, nextLabel], true);

        if (affected !== 1) {
            throw new Error(`Expected to find church project ${projectId} with label ${previousLabel}.`);
        }
    }
}
