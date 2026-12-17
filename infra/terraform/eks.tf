module "eks" {
  source = "git::https://github.com/terraform-aws-modules/terraform-aws-eks.git?ref=v21.30.2"

  name               = var.name
  kubernetes_version = var.kubernetes_version

  vpc_id     = module.vpc.vpc_id
  subnet_ids = module.vpc.private_subnets

  endpoint_public_access                   = true # CI reaches the API with OIDC-issued tokens; no static kubeconfig
  enable_cluster_creator_admin_permissions = true
  enable_irsa                              = true

  addons = {
    coredns                = {}
    kube-proxy             = {}
    vpc-cni                = { before_compute = true }
    eks-pod-identity-agent = { before_compute = true }
    metrics-server         = {} # HPA needs resource metrics
  }

  # Pods use the node SG (VPC CNI). The module default only opens node-to-node 53 and 1025-65535, so a
  # pod on one node could not reach ingress-nginx (80/443) on the other: in-cluster callers and
  # NLB traffic hopping nodes timed out (#79). Kubernetes NetworkPolicies still restrict pod-to-pod.
  node_security_group_additional_rules = {
    ingress_self_http = {
      description = "Node to node pod traffic to ingress-nginx HTTP/HTTPS"
      protocol    = "tcp"
      from_port   = 80
      to_port     = 443
      type        = "ingress"
      self        = true
    }
  }

  eks_managed_node_groups = {
    app = {
      instance_types = var.node_instance_types
      capacity_type  = var.node_capacity_type
      min_size       = var.node_min
      max_size       = var.node_max
      desired_size   = var.node_min
      labels         = { workload = "app" }
    }
  }

  # GitHub Actions deploy role gets namespace-scoped edit rights (dev + prod namespaces only).
  access_entries = {
    github_deploy = {
      principal_arn = aws_iam_role.github_deploy.arn
      policy_associations = {
        edit = {
          policy_arn   = "arn:aws:eks::aws:cluster-access-policy/AmazonEKSEditPolicy"
          access_scope = { type = "namespace", namespaces = [for e in var.environments : "silteme-${e}"] }
        }
      }
    }
  }
}
