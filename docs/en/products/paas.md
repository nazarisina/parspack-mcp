# PaaS

[فارسی](../../fa/products/paas.md) · [All PaaS tools](../../tools-reference.md#paas) · [Docs home](../../../README.md)

Parspack PaaS runs applications on managed Kubernetes clusters: ready-made templates (databases, platforms such as n8n, programming-language runtimes) and your own code from Git or an uploaded archive, with domains, backups, environment variables and metrics. parspack-mcp is an unofficial project; it exposes the PaaS API as tools with the prefix `paas_` against the base URL `https://my.parspack.com/api/paas`.

There are 131 tools: 63 read-only, 21 destructive and 4 billable. With the default settings 106 of them are enabled (131 minus 21 destructive minus 4 billable).

## What you can do

### Applications (55)

The core of the API.

- **Finding applications:** `paas_list_applications` lists every application service across namespaces and clusters (one row per deployment; the main row has `metadata.name` equal to `metadata.applicationName`). `paas_list_deployments_in_the_namespace` and `paas_list_deployment_names_for_an_application` narrow it down. `paas_get_application_service_details` is the source of truth for status (`status.phase`, `status.ready`).
- **Creating:** `paas_validate_an_application_source` checks a Git repository or archive, `paas_check_application_name_availability` checks the name, `paas_generate_a_signed_upload_url` gives an upload URL for archives and files, and `paas_create_an_application` (billable) creates the application from a template.
- **Power and lifecycle:** `paas_restart_an_application` and `paas_power_on_an_application` are enabled by default; `paas_power_off_an_application` is destructive. Deleting is destructive too: `paas_delete_an_application` (or its PUT variant `paas_put_delete_an_application`, see `paas_list_delete_reasons`) and `paas_delete_an_application_service` for one deployment.
- **Scaling and resources:** `paas_change_replica_count` and `paas_change_resources_v2_supports_disks` (CPU, RAM and persistent disks) are billable. `paas_sync_persistent_volumes` is destructive because it can delete volume claims.
- **Source, builds and images:** `paas_get_source_code_info`, `paas_update_application_source`, `paas_switch_the_source_to_git`, `paas_switch_the_source_to_a_binary_file`, `paas_deploy_an_uploaded_file`, `paas_deploy_from_a_file_path`, `paas_validate_a_file_path`, `paas_list_builds`, `paas_redeploy_a_build`, `paas_update_the_build_history_limit`, `paas_list_application_images`, `paas_change_the_image_tag`. Destructive: `paas_roll_back_an_application_image`, `paas_delete_an_application_image` and `paas_set_image_retention_limit`.
- **CI/CD webhook:** `paas_get_the_ci_cd_webhook`, `paas_generate_the_ci_cd_webhook`, `paas_remove_the_ci_cd_webhook` (destructive).
- **Template and parameters:** `paas_get_application_parameters`, `paas_update_application_parameters` (may trigger a rebuild), `paas_get_template_config_details`, `paas_get_the_upgrade_template`, `paas_upgrade_the_application_template`, `paas_list_application_services_for_a_template_upgrade`.
- **Pods and monitoring (read-only):** `paas_list_pods`, `paas_get_a_pod`, `paas_get_pod_logs`, `paas_pod_metrics`, `paas_pod_metric_series` (CPU, memory, disk, bandwidth), `paas_list_events`, `paas_check_readiness`. `paas_restart_a_pod` recreates one pod.
- **Features:** `paas_list_application_features` and `paas_run_a_feature_action` enable or disable panels such as a file manager or phpMyAdmin.
- **AI assistant:** `paas_get_the_ai_response`, `paas_generate_an_ai_response` and `paas_rate_an_ai_response` work with Parspack's AI explanation of failed builds and jobs.

### Jobs (3)

Long-running work (create, power, backup, update) is tracked as jobs: `paas_list_jobs`, `paas_get_a_job` (progress and child jobs) and `paas_get_job_logs` (build or pod logs, plus the AI response for a failed job). All read-only.

### Environment (10)

`paas_get_environment_variables` shows each container's variables, including those from secrets and config maps. `paas_update_environment_variables` replaces them (and attaches or detaches config maps and secrets), then rolls out the application. Config maps and secrets: `paas_list_config_maps`, `paas_list_secrets` (values are not returned), `paas_list_configs_and_secrets`, `paas_create_or_update_a_config_map`, `paas_create_or_update_a_secret`, `paas_parse_an_env_file`, and the destructive `paas_delete_a_config_map` and `paas_delete_a_secret`.

### Networking (10)

Services: `paas_list_services`, `paas_create_a_service`, `paas_add_or_change_service_ports` (send the full port list), `paas_add_a_load_balancer_service`, `paas_delete_a_service` (destructive). Domains (routes): `paas_check_whether_a_domain_exists`, `paas_list_domains_of_a_service`, `paas_add_a_domain_route`, `paas_update_a_domain_route` (target service, port, certificate) and `paas_delete_a_domain` (destructive).

### Backups (11)

`paas_list_backups`, `paas_create_a_backup`, `paas_pause_or_resume_the_backup_schedule`, `paas_prepare_a_backup_download` / `paas_download_a_backup`, and `paas_list_buckets_available_for_a_backup` / `paas_upload_a_backup_to_cloud_storage`. Before restoring, `paas_preview_a_restore` shows which volumes will be replaced. Destructive: `paas_restore_a_backup`, `paas_delete_a_backup` and `paas_set_the_backup_schedule_count`.

### Catalog (11)

Everything you need before creating an application, all read-only: `paas_list_active_templates`, `paas_list_template_categories`, `paas_get_a_template` (required parameters and minimum resources), `paas_list_zones_data_centers` (data centers and their `cluster_id`s), `paas_list_active_clusters`, `paas_list_allowed_resource_values` (valid CPU, RAM and storage values), `paas_list_plans`, `paas_list_plans_for_a_template`, `paas_list_cost_plans_for_the_default_cluster`, `paas_list_cost_plans_for_a_cluster` and `paas_get_template_total_cost`.

### Billing (6)

`paas_show_credit` (credit and daily cost, optionally per application), `paas_show_the_credit_chart`, `paas_list_usage_by_namespace` and `paas_list_usage_by_deployment` are read-only. `paas_claim_a_gift` redeems a gift code and is not billable. `paas_charge_the_wallet` is billable and deprecated.

### Account (8)

Namespaces (projects): `paas_list_my_namespaces`, `paas_create_a_namespace`, `paas_delete_a_namespace` (destructive; removes it from every cluster). API keys: `paas_list_api_keys`, `paas_create_an_api_key`, `paas_update_an_api_key`, `paas_delete_an_api_key` (destructive). `paas_get_user_settings` returns menu access and platform features.

### Registries (4)

Credentials for private container registries: `paas_list_registries`, `paas_get_a_registry`, `paas_create_a_registry` and `paas_delete_a_registry` (destructive).

### Source control (12)

GitHub: `paas_start_the_github_redirect`, `paas_complete_the_github_callback`, `paas_list_github_repositories`, `paas_list_github_branches`, `paas_disconnect_github` (destructive). Private Git servers: `paas_list_private_git_accounts`, `paas_get_a_private_git_account`, `paas_create_a_private_git_account`, `paas_update_a_private_git_account`, `paas_list_private_git_repositories`, `paas_list_private_git_branches`, `paas_delete_a_private_git_account` (destructive).

### System (1)

`paas_show_healthcheck` returns the platform's maintenance and global messages. Useful when everything fails at once.

## Helpful curated tools

- `parspack_account_overview`: lists your PaaS applications with phase, readiness, replicas and domains next to the other products. It counts applications, not deployments.
- `parspack_list_all`: fetch every page of a list such as `paas_list_jobs`.
- `parspack_find_zone` and `parspack_upsert_dns_record`: when the application's custom domain is on Parspack CDN, add the DNS record that points it to the application.

`parspack_wait_for_action` is for Cloud Server only; for PaaS, follow `paas_list_jobs` / `paas_get_a_job` or poll `paas_get_application_service_details`.

## Safety notes

- **Billable (4):** `paas_create_an_application`, `paas_change_resources_v2_supports_disks`, `paas_change_replica_count` and `paas_charge_the_wallet`. They need `PARSPACK_ALLOW_BILLING=true`. `paas_claim_a_gift` adds credit and is always available.
- **Destructive (21):** power off, every delete (application, application service, image, backup, config map, secret, service, domain, registry, namespace, API key, private Git account, CI/CD webhook), image roll back, backup restore, GitHub disconnect, `paas_sync_persistent_volumes`, and the two retention settings `paas_set_the_backup_schedule_count` and `paas_set_image_retention_limit` (lowering them deletes old backups or the images a rollback would need).
- **Allowed by default:** restart, power on, redeploying a build, changing the image tag, and pod restarts. They can cause a short interruption but do not delete data.
- `paas_update_environment_variables` replaces the whole set. Send the full list of variables, not only the one you change, or the others are removed. Read them with `paas_get_environment_variables` first.
- Source and parameter changes (`paas_update_application_source`, `paas_update_application_parameters`, `paas_upgrade_the_application_template`) are enabled by default and redeploy the application.
- `paas_get_a_private_git_account`, `paas_get_the_ci_cd_webhook` and `paas_prepare_a_backup_download` are read-only but can return secrets (Git credentials, webhook secret, archive password).

## Example prompts

- "Which of my PaaS apps are not ready, and why?"
  → uses `paas_list_applications`, `paas_list_events`, `paas_get_pod_logs`
- "Show me the CPU and memory of my n8n app over the last hour."
  → uses `paas_list_applications`, `paas_list_pods`, `paas_pod_metrics`
- "Restart the app my-api and tell me when it is ready again."
  → uses `paas_restart_an_application`, `paas_get_application_service_details`
- "Add `LOG_LEVEL=debug` to my-api without changing the other variables."
  → uses `paas_get_environment_variables`, `paas_update_environment_variables`
- "Attach api.example.com to my-api and point the DNS on the CDN to it."
  → uses `paas_list_services`, `paas_add_a_domain_route`, `parspack_upsert_dns_record`

## Tips

- An application service is addressed by `applicationServiceKind` (usually `deployment`) and `deploymentConfig`, the deployment name (`metadata.name` in `paas_list_applications`, for example `bdd-n8n-1a2b`).
- Many calls take `cluster_id` (from `paas_list_zones_data_centers`, `activeClusters[].id`) and a `namespace` header. Set `PARSPACK_PAAS_NAMESPACE` to give the namespace a default when a call does not pass one.
- Authentication: a bearer token (`PARSPACK_API_TOKEN` or `PARSPACK_PAAS_TOKEN`) or a PaaS API key from *Developer settings* in `PARSPACK_PAAS_API_KEY`, sent as `x-api-key`.
- Creating an application returns quickly, but the application becomes ready only after a few minutes. Follow it with `paas_list_jobs` or `paas_get_application_service_details`, and use `paas_get_job_logs` when a job fails.
- Before `paas_create_an_application`, read `paas_get_a_template` for the required `parameters` and `paas_list_allowed_resource_values` for valid CPU and RAM values; `paas_get_template_total_cost` shows the price.
- `paas_change_replica_count` is not available for non-scalable applications or applications with persistent volumes.
