import { Controller, Get, Header, Res } from '@nestjs/common';
import type { Response } from 'express';
import swaggerUi from 'swagger-ui-express';
import { Public } from '../auth/infrastructure/decorators/auth.decorators';
import { getOpenApiDocument } from './openapi-generator';

@Controller()
export class DocsController {
  private readonly document = getOpenApiDocument();

  @Public()
  @Get('openapi.json')
  getOpenApi(): Record<string, unknown> {
    return this.document as unknown as Record<string, unknown>;
  }

  @Public()
  @Get('docs')
  @Header('Content-Type', 'text/html; charset=utf-8')
  getDocs(@Res() res: Response): void {
    const html = swaggerUi.generateHTML(this.document, {
      customSiteTitle: 'Nyx API Documentation',
      swaggerUrl: '/openapi.json',
      customCss: '.swagger-ui .topbar { display: none }',
    });
    res.send(html);
  }
}
