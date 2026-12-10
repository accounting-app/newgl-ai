import type {
  CategorizationService,
  ColumnMappingService,
  CredentialsService,
  DocumentExtractionService,
  PayeeRulesService,
  UsageService
} from "@/application/contracts";

export type ServiceContainer = {
  credentialsService: CredentialsService;
  usageService: UsageService;
  columnMappingService: ColumnMappingService;
  payeeRulesService: PayeeRulesService;
  categorizationService: CategorizationService;
  documentExtractionService: DocumentExtractionService;
};
