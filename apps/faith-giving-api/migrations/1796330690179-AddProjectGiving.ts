import { MigrationInterface, QueryRunner } from "typeorm";

export class AddProjectGiving1796330690179 implements MigrationInterface {

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE offering_type
            ADD COLUMN is_project boolean NOT NULL DEFAULT FALSE
        `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('ALTER TABLE offering_type DROP COLUMN is_project');
    }

}
